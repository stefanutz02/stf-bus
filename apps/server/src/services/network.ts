// Cache-ul rețelei: linii, stații și variantele de traseu în vigoare ACUM.
// Toate serviciile (simulator, urmărire GPS, ETA, planificator) citesc de aici.
import type { Direction, LineDto, LngLat, NetworkDto, RouteVariantDto, StopDto } from '@stfbus/shared';
import { cumulativeDistances } from '@stfbus/shared';
import { prisma } from '../db';
import { lineDto, stopDto, variantDto } from '../dto';
import { bus } from '../events';
import { clock } from '../clock';

export interface RuntimeVariant extends RouteVariantDto {
  geometry: LngLat[];
  cum: number[];
  lengthM: number;
  line: LineDto;
  color: string;
  headsign: string;
  /** stațiile valide (fără cele suspendate), cu distanța pe traseu */
  stopPoints: { stopId: number; seq: number; distanceM: number }[];
}

interface Snapshot {
  lines: Map<number, LineDto>;
  stops: Map<number, StopDto>;
  allVariants: RouteVariantDto[];
  active: RuntimeVariant[];
  activeByKey: Map<string, RuntimeVariant>;
  builtAt: number;
}

let snap: Snapshot | null = null;
let building: Promise<Snapshot> | null = null;

const key = (lineId: number, dir: Direction) => `${lineId}:${dir}`;

/** Varianta în vigoare la momentul `at`: devierea activă dacă există, altfel cea normală */
function resolveActive(variants: RouteVariantDto[], at: number): RouteVariantDto[] {
  const groups = new Map<string, RouteVariantDto[]>();
  for (const v of variants) {
    if (v.status !== 'ACTIVE' || !v.geometry || v.geometry.length < 2) continue;
    const k = key(v.lineId, v.direction);
    groups.set(k, [...(groups.get(k) ?? []), v]);
  }
  const out: RouteVariantDto[] = [];
  for (const list of groups.values()) {
    const detour = list.find(
      (v) =>
        v.kind === 'DETOUR' &&
        (!v.validFrom || Date.parse(v.validFrom) <= at) &&
        (!v.validTo || Date.parse(v.validTo) > at),
    );
    const normal = list.find((v) => v.kind === 'NORMAL');
    const chosen = detour ?? normal;
    if (chosen) out.push(chosen);
  }
  return out;
}

async function build(): Promise<Snapshot> {
  const [lines, stops, variants] = await Promise.all([
    prisma.line.findMany({ orderBy: { code: 'asc' } }),
    prisma.stop.findMany({ orderBy: { name: 'asc' } }),
    prisma.routeVariant.findMany({ where: { status: { in: ['ACTIVE', 'DRAFT'] } }, include: { stops: true } }),
  ]);
  const lineMap = new Map(lines.map((l) => [l.id, lineDto(l)]));
  const stopMap = new Map(stops.map((s) => [s.id, stopDto(s)]));
  const all = variants.map(variantDto);
  const active: RuntimeVariant[] = [];
  for (const v of resolveActive(all, clock.nowMs())) {
    const line = lineMap.get(v.lineId);
    if (!line || !line.active) continue;
    const geometry = v.geometry!;
    const cum = cumulativeDistances(geometry);
    const suspended = new Set(v.suspendedStopIds);
    const stopPoints = v.stops
      .filter((s) => !suspended.has(s.stopId) && stopMap.get(s.stopId)?.active !== false)
      .map((s) => ({ stopId: s.stopId, seq: s.seq, distanceM: s.distanceM ?? 0 }));
    const last = v.stops[v.stops.length - 1];
    active.push({
      ...v,
      geometry,
      cum,
      lengthM: cum[cum.length - 1],
      line,
      color: v.direction === 'OUTBOUND' ? line.colorOutbound : line.colorInbound,
      headsign: (last && stopMap.get(last.stopId)?.name) || line.name,
      stopPoints,
    });
  }
  return {
    lines: lineMap,
    stops: stopMap,
    allVariants: all,
    active,
    activeByKey: new Map(active.map((v) => [key(v.lineId, v.direction), v])),
    builtAt: Date.now(),
  };
}

let snapSig = '';
let lastCheck = 0;
async function dbSignature(): Promise<string> {
  const [l, s, v, vs] = await Promise.all([
    prisma.line.aggregate({ _max: { updatedAt: true }, _count: true }),
    prisma.stop.aggregate({ _max: { updatedAt: true }, _count: true }),
    prisma.routeVariant.aggregate({ _max: { updatedAt: true }, _count: true }),
    prisma.routeVariantStop.count(),
  ]);
  return [l, s, v].map((x) => `${x._count}:${x._max.updatedAt?.getTime() ?? 0}`).join('|') + `|${vs}`;
}

export const network = {
  async get(): Promise<Snapshot> {
    // Modificări făcute din alt proces (ex. npm run seed:demo): comparăm la cel mult 3 s
    // o semnătură ieftină a tabelelor și reconstruim doar dacă s-a schimbat ceva.
    if (snap && Date.now() - lastCheck > 3000) {
      lastCheck = Date.now();
      const sig = await dbSignature();
      if (sig !== snapSig) {
        snapSig = sig;
        this.invalidate('external');
      }
    }
    if (snap) return snap;
    if (!building) {
      building = Promise.all([build(), dbSignature()]).then(([s, sig]) => {
        snap = s;
        snapSig = sig;
        lastCheck = Date.now();
        building = null;
        return s;
      });
    }
    return building;
  },
  /** Varianta în vigoare pentru linie + sens */
  async active(lineId: number, dir: Direction) {
    return (await this.get()).activeByKey.get(key(lineId, dir)) ?? null;
  },
  invalidate(reason = 'update') {
    snap = null;
    bus.emit('network:changed', reason);
  },
  async dto(): Promise<NetworkDto> {
    const s = await this.get();
    return {
      lines: [...s.lines.values()].filter((l) => l.active),
      stops: [...s.stops.values()].filter((st) => st.active),
      variants: s.active.map(({ cum, line, color, headsign, stopPoints, ...v }) => v),
      generatedAt: new Date().toISOString(),
    };
  },
};

// Devierile au interval de valabilitate: verificăm periodic dacă s-a schimbat varianta în vigoare.
let lastSignature = '';
setInterval(async () => {
  if (!snap) return;
  const sig = resolveActive(snap.allVariants, clock.nowMs()).map((v) => v.id).sort().join(',');
  const cur = snap.active.map((v) => v.id).sort().join(',');
  if (sig !== cur && sig !== lastSignature) {
    lastSignature = sig;
    network.invalidate('schedule');
  }
}, 5000).unref();
