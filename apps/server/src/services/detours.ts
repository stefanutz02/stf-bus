// Devieri: zonă închisă → liniile afectate → rută ocolitoare → aprobare → revenire automată.
import type { Direction, LngLat } from '@stfbus/shared';
import { bearingDeg, cumulativeDistances, distanceToPolygon, lineIntersectsPolygon, pointInPolygon, projectOnLine } from '@stfbus/shared';
import { prisma, parseJson } from '../db';
import { clock } from '../clock';
import { network } from './network';
import { routeThrough } from './routing';
import { waypoints, computeVariantGeometry } from './variantGeometry';
import type { ViaPoint } from '@stfbus/shared';

/** Marja în jurul zonei: stațiile mai aproape de atât de zona închisă se suspendă */
const STOP_MARGIN_M = 20;

export interface TempStopProposal {
  forStopId: number;
  name: string;
  lat: number;
  lng: number;
}

export interface AffectedVariant {
  variantId: number;
  lineId: number;
  lineCode: string;
  lineName: string;
  direction: Direction;
  color: string;
  normalGeometry: LngLat[];
  detourGeometry: LngLat[] | null;
  normalLengthM: number;
  detourLengthM: number | null;
  suspendedStops: { id: number; name: string }[];
  tempStops: TempStopProposal[];
  provider: string | null;
  warning: string | null;
  error: string | null;
}

export interface DetourProposal {
  closureId: number;
  affected: AffectedVariant[];
  checkedVariants: number;
}

const proposals = new Map<number, DetourProposal>();

export function ringOf(geometryJson: string): LngLat[] {
  const g = parseJson<{ type: string; coordinates: LngLat[][] }>(geometryJson, { type: 'Polygon', coordinates: [[]] });
  return g.coordinates[0] ?? [];
}

/** „Bufferează” un traseu de stradă într-un poligon îngust (închidere de tronson) */
export function bufferLine(line: LngLat[], widthM = 18): LngLat[] {
  const left: LngLat[] = [];
  const right: LngLat[] = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const brg = (bearingDeg(a, b) * Math.PI) / 180;
    const [x, y] = line[i];
    const kx = 111320 * Math.cos((y * Math.PI) / 180);
    const dx = (Math.cos(brg) * widthM) / kx; // perpendicular: (cos, -sin) în coordonate est/nord
    const dy = (-Math.sin(brg) * widthM) / 110540;
    left.push([x - dx, y - dy]);
    right.push([x + dx, y + dy]);
  }
  // capete puțin prelungite, ca intersecțiile de la capete să fie incluse
  const ring = [...left, ...right.reverse()];
  ring.push(ring[0]);
  return ring;
}

export async function analyzeClosure(closureId: number): Promise<DetourProposal> {
  const closure = await prisma.closure.findUniqueOrThrow({ where: { id: closureId } });
  const ring = ringOf(closure.geometry);
  const snap = await network.get();
  // analizăm variantele NORMALE active (devierile se construiesc pornind de la ele)
  const normals = snap.allVariants.filter((v) => v.kind === 'NORMAL' && v.status === 'ACTIVE' && v.geometry && v.geometry.length > 1);
  const affected: AffectedVariant[] = [];

  for (const v of normals) {
    const geom = v.geometry!;
    const hit = lineIntersectsPolygon(geom, ring);
    if (!hit.hit) continue;
    const line = snap.lines.get(v.lineId);
    if (!line) continue;
    const stops = v.stops.map((s) => ({ ...s, stop: snap.stops.get(s.stopId)! })).filter((s) => s.stop);
    const suspended = stops.filter((s) => distanceToPolygon([s.stop.lng, s.stop.lat], ring) <= STOP_MARGIN_M);
    const suspendedIds = new Set(suspended.map((s) => s.stopId));
    const kept = stops.filter((s) => !suspendedIds.has(s.stopId));
    const vias = v.viaPoints.filter((p) => !pointInPolygon([p.lng, p.lat], ring));

    const base: AffectedVariant = {
      variantId: v.id,
      lineId: v.lineId,
      lineCode: line.code,
      lineName: line.name,
      direction: v.direction,
      color: v.direction === 'OUTBOUND' ? line.colorOutbound : line.colorInbound,
      normalGeometry: geom,
      detourGeometry: null,
      normalLengthM: v.lengthM ?? cumulativeDistances(geom).at(-1)!,
      detourLengthM: null,
      suspendedStops: suspended.map((s) => ({ id: s.stopId, name: s.stop.name })),
      tempStops: [],
      provider: null,
      warning: null,
      error: null,
    };

    if (kept.length < 2) {
      base.error = 'Aproape toate stațiile liniei sunt în zona închisă – linia trebuie suspendată, nu deviată.';
      affected.push(base);
      continue;
    }
    // indexul punctelor de trecere se raportează la lista de stații păstrate
    const keptIndex = (origIdx: number) => Math.max(0, kept.filter((k) => k.seq <= origIdx).length - 1);
    const remappedVias: ViaPoint[] = vias.map((p) => ({ ...p, afterIndex: keptIndex(p.afterIndex) }));
    try {
      const r = await routeThrough(waypoints(kept.map((s) => [s.stop.lng, s.stop.lat] as LngLat), remappedVias), { avoid: [ring] });
      if (lineIntersectsPolygon(r.geometry, ring).hit) throw new Error('Nu există o rută care să ocolească complet zona.');
      base.detourGeometry = r.geometry;
      base.detourLengthM = r.distanceM;
      base.provider = r.provider;
      base.warning = r.warning ?? null;
      // stații temporare: cel mai apropiat punct de pe ocolire, în afara zonei
      for (const s of suspended) {
        const p = projectOnLine(r.geometry, [s.stop.lng, s.stop.lat]);
        if (p.offset > 900) continue;
        if (distanceToPolygon(p.point, ring) < STOP_MARGIN_M + 10) continue;
        if (base.tempStops.some((t) => Math.abs(t.lat - p.point[1]) + Math.abs(t.lng - p.point[0]) < 0.0008)) continue;
        base.tempStops.push({ forStopId: s.stopId, name: `${s.stop.name} (temporară)`, lat: p.point[1], lng: p.point[0] });
      }
    } catch (e) {
      base.error = (e as Error).message;
    }
    affected.push(base);
  }

  const proposal = { closureId, affected, checkedVariants: normals.length };
  proposals.set(closureId, proposal);
  return proposal;
}

export function getProposal(closureId: number) {
  return proposals.get(closureId) ?? null;
}

export interface ApplyChoice {
  variantId: number;
  tempStops: TempStopProposal[];
}

/** Aplică devierile aprobate: stații temporare + variante DETOUR active pe intervalul închiderii */
export async function applyClosure(closureId: number, choices: ApplyChoice[]) {
  const closure = await prisma.closure.findUniqueOrThrow({ where: { id: closureId } });
  const proposal = proposals.get(closureId) ?? (await analyzeClosure(closureId));
  const ring = ringOf(closure.geometry);
  const created: number[] = [];

  for (const choice of choices) {
    const a = proposal.affected.find((x) => x.variantId === choice.variantId);
    if (!a || a.error || !a.detourGeometry) continue;
    const baseVariant = await prisma.routeVariant.findUniqueOrThrow({ where: { id: a.variantId }, include: { stops: { orderBy: { seq: 'asc' } } } });

    // stațiile temporare aprobate se inserează în locul stației suspendate
    const tempFor = new Map<number, number>();
    for (const t of choice.tempStops) {
      const code = `T${closureId}-${t.forStopId}-${baseVariant.direction === 'OUTBOUND' ? 'T' : 'R'}`;
      const existing = await prisma.stop.findUnique({ where: { code } });
      const stop =
        existing ??
        (await prisma.stop.create({
          data: { name: t.name.slice(0, 80), code, lat: t.lat, lng: t.lng, isTemporary: true, active: true, notes: `Stație temporară – ${closure.name}` },
        }));
      if (existing) await prisma.stop.update({ where: { id: existing.id }, data: { active: true, lat: t.lat, lng: t.lng, name: t.name.slice(0, 80) } });
      tempFor.set(t.forStopId, stop.id);
    }
    const suspendedIds = a.suspendedStops.map((s) => s.id);
    const orderedStopIds: number[] = [];
    for (const s of baseVariant.stops) {
      orderedStopIds.push(s.stopId);
      const temp = tempFor.get(s.stopId);
      if (temp) orderedStopIds.push(temp);
    }
    const vias = parseJson<ViaPoint[]>(baseVariant.viaPoints, []).filter((p) => !pointInPolygon([p.lng, p.lat], ring));
    // o deviere anterioară pentru aceeași închidere și variantă se arhivează
    await prisma.routeVariant.updateMany({ where: { closureId, baseVariantId: a.variantId, status: 'ACTIVE' }, data: { status: 'ARCHIVED' } });
    const detour = await prisma.routeVariant.create({
      data: {
        lineId: baseVariant.lineId,
        direction: baseVariant.direction,
        kind: 'DETOUR',
        status: 'ACTIVE',
        reason: closure.reason || closure.name,
        validFrom: closure.validFrom,
        validTo: closure.validTo,
        closureId,
        baseVariantId: baseVariant.id,
        suspendedStopIds: JSON.stringify(suspendedIds),
        viaPoints: JSON.stringify(vias),
        stops: { create: orderedStopIds.map((stopId, seq) => ({ stopId, seq })) },
      },
    });
    try {
      await computeVariantGeometry(detour.id, { avoid: [ring] });
    } catch {
      // rezervă: geometria propusă deja calculată la analiză
      await prisma.routeVariant.update({ where: { id: detour.id }, data: { geometry: JSON.stringify(a.detourGeometry), lengthM: a.detourLengthM } });
    }
    created.push(detour.id);
  }
  await prisma.closure.update({ where: { id: closureId }, data: { status: 'APPLIED' } });
  network.invalidate('detour');
  return { created };
}

export async function cancelClosure(closureId: number) {
  await deactivate(closureId, 'CANCELLED');
}

async function deactivate(closureId: number, status: 'CANCELLED' | 'EXPIRED') {
  const variants = await prisma.routeVariant.findMany({ where: { closureId, kind: 'DETOUR', status: 'ACTIVE' } });
  await prisma.routeVariant.updateMany({ where: { id: { in: variants.map((v) => v.id) } }, data: { status: status === 'EXPIRED' ? 'EXPIRED' : 'ARCHIVED' } });
  await prisma.stop.updateMany({ where: { code: { startsWith: `T${closureId}-` }, isTemporary: true }, data: { active: false } });
  await prisma.closure.update({ where: { id: closureId }, data: { status } });
  proposals.delete(closureId);
  network.invalidate('detour-end');
}

/** La expirarea intervalului: revenire automată la traseul normal */
export function startDetourExpiryJob() {
  setInterval(async () => {
    const now = new Date(clock.nowMs());
    const expired = await prisma.closure.findMany({ where: { status: 'APPLIED', validTo: { lte: now } } });
    for (const c of expired) await deactivate(c.id, 'EXPIRED');
  }, 15_000).unref();
}
