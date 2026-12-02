// Urmărirea vehiculelor din pozițiile GPS (reale sau simulate – același flux).
// Pentru fiecare poziție: potrivire pe varianta liniei (map-matching), progres pe traseu,
// detectarea începutului de cursă, potrivire cu orarul și calculul întârzierii.
import type { Direction, PositionSource, VehicleLiveDto } from '@stfbus/shared';
import { angleDiff, projectOnLine } from '@stfbus/shared';
import { network, type RuntimeVariant } from './network';
import { departuresAround, plannedOffsetS } from './schedule';
import { bus } from '../events';
import { clock } from '../clock';

export interface Track {
  vehicleId: number;
  fleetNumber: string;
  lineId: number | null;
  lat: number;
  lng: number;
  bearing: number;
  speedKmh: number;
  source: PositionSource;
  /** momentul poziției (ceasul sistemului) */
  atMs: number;
  /** momentul primirii (ceas real) – pentru expirare */
  receivedReal: number;
  variantId: number | null;
  direction: Direction | null;
  progressM: number | null;
  offsetM: number | null;
  tripStartMs: number | null;
  schedDepMs: number | null;
  delayS: number | null;
  /** viteză medie netezită pe traseu (m/s), folosită de ETA */
  avgSpeedMps: number | null;
  lastProgress: { atMs: number; along: number } | null;
}

const tracks = new Map<number, Track>();
const STALE_REAL_MS = 90_000;

interface Candidate {
  v: RuntimeVariant;
  along: number;
  offset: number;
  bearing: number;
}

async function candidatesFor(lineId: number, lat: number, lng: number): Promise<Candidate[]> {
  const snap = await network.get();
  return snap.active
    .filter((v) => v.lineId === lineId)
    .map((v) => {
      const p = projectOnLine(v.geometry, [lng, lat], v.cum);
      return { v, along: p.along, offset: p.offset, bearing: p.bearing };
    });
}

function choose(t: Track | undefined, cands: Candidate[], bearing: number, speedKmh: number): Candidate | null {
  const near = cands.filter((c) => c.offset < 80);
  if (!near.length) return null;
  const moving = speedKmh > 4;
  const cur = t?.variantId != null ? near.find((c) => c.v.id === t.variantId) : undefined;
  if (cur && t?.progressM != null) {
    const atEnd = t.progressM >= cur.v.lengthM - 60;
    // la capăt: trecem pe cealaltă variantă doar când autobuzul a pornit pe ea
    if (atEnd) {
      const next = near.find((c) => c.v.id !== cur.v.id && c.along > 25 && c.along < 600 && c.offset < 35);
      if (next) return next;
    }
    const goingBack = cur.along < t.progressM - 150;
    if (!goingBack && (!moving || angleDiff(cur.bearing, bearing) < 75 || cur.offset < 15)) return cur;
  }
  const scored = near
    .map((c) => {
      let score = c.offset;
      if (moving && angleDiff(c.bearing, bearing) > 75) score += 200;
      // autobuz oprit la un capăt comun: preferăm începutul cursei
      if (!moving && c.along < 40) score -= 10;
      return { c, score };
    })
    .sort((a, b) => a.score - b.score);
  return scored[0].c;
}

async function matchSchedule(tr: Track, v: RuntimeVariant) {
  if (tr.tripStartMs == null) return;
  const deps = await departuresAround(v.lineId, v.direction, tr.tripStartMs);
  // autobuzul pleacă rareori mai devreme cu >3 min; poate pleca mult mai târziu
  let best: number | null = null;
  for (const d of deps) {
    const diff = tr.tripStartMs - d;
    if (diff >= -180_000 && diff <= 45 * 60_000 && (best == null || Math.abs(diff) < Math.abs(tr.tripStartMs - best))) best = d;
  }
  tr.schedDepMs = best;
}

export const tracker = {
  async ingest(p: {
    vehicleId: number;
    fleetNumber: string;
    lineId: number | null;
    lat: number;
    lng: number;
    bearing: number;
    speedKmh: number;
    atMs: number;
    source: PositionSource;
  }) {
    const prev = tracks.get(p.vehicleId);
    const tr: Track = prev ?? {
      ...p,
      receivedReal: Date.now(),
      variantId: null,
      direction: null,
      progressM: null,
      offsetM: null,
      tripStartMs: null,
      schedDepMs: null,
      delayS: null,
      avgSpeedMps: null,
      lastProgress: null,
    };
    Object.assign(tr, { lat: p.lat, lng: p.lng, bearing: p.bearing, speedKmh: p.speedKmh, atMs: p.atMs, source: p.source, lineId: p.lineId, fleetNumber: p.fleetNumber, receivedReal: Date.now() });

    if (p.lineId != null) {
      const c = choose(prev, await candidatesFor(p.lineId, p.lat, p.lng), p.bearing, p.speedKmh);
      if (!c) {
        tr.variantId = null;
        tr.direction = null;
        tr.progressM = null;
        tr.offsetM = null;
        tr.delayS = null;
      } else {
        const switched = tr.variantId !== c.v.id;
        if (switched) {
          tr.variantId = c.v.id;
          tr.direction = c.v.direction;
          tr.tripStartMs = null;
          tr.schedDepMs = null;
          tr.delayS = null;
          tr.lastProgress = null;
        }
        // începutul cursei: când autobuzul se desprinde de capăt. Dacă îl vedem prima dată
        // deja pe traseu (ex. după repornirea serverului), estimăm plecarea din timpul planificat.
        if (tr.tripStartMs == null && c.along > 30) {
          const wasAtStart = !switched && (tr.progressM ?? Infinity) <= 30;
          const justSwitched = switched && prev != null && c.along < 600;
          tr.tripStartMs = wasAtStart || justSwitched
            ? p.atMs - (c.along / Math.max(2, p.speedKmh / 3.6)) * 1000
            : p.atMs - plannedOffsetS(c.v, c.along) * 1000;
          await matchSchedule(tr, c.v);
        }
        // viteza medie pe traseu (netezită) din progresul real
        if (tr.lastProgress && p.atMs > tr.lastProgress.atMs) {
          const dt = (p.atMs - tr.lastProgress.atMs) / 1000;
          const v = Math.max(0, (c.along - tr.lastProgress.along) / dt);
          if (dt >= 1 && v < 30) tr.avgSpeedMps = tr.avgSpeedMps == null ? v : tr.avgSpeedMps * 0.9 + v * 0.1;
        }
        tr.lastProgress = { atMs: p.atMs, along: c.along };
        tr.progressM = c.along;
        tr.offsetM = c.offset;
        if (tr.schedDepMs != null && c.along > 30) {
          const raw = (p.atMs - tr.schedDepMs) / 1000 - plannedOffsetS(c.v, c.along);
          tr.delayS = tr.delayS == null ? raw : tr.delayS * 0.8 + raw * 0.2;
        }
      }
    }
    tracks.set(p.vehicleId, tr);
    bus.emit('position', tr);
    return tr;
  },

  all(): Track[] {
    const now = Date.now();
    for (const [id, t] of tracks) if (now - t.receivedReal > STALE_REAL_MS) tracks.delete(id);
    return [...tracks.values()];
  },

  get(vehicleId: number) {
    return tracks.get(vehicleId);
  },

  removeWhere(pred: (t: Track) => boolean) {
    for (const [id, t] of tracks) if (pred(t)) tracks.delete(id);
  },

  /** reevaluează potrivirea pe variante (după o schimbare de rețea, ex. deviere activată) */
  resetMatching() {
    for (const t of tracks.values()) {
      t.variantId = null;
      t.progressM = null;
    }
  },

  async liveDtos(): Promise<VehicleLiveDto[]> {
    const snap = await network.get();
    const byId = new Map(snap.active.map((v) => [v.id, v]));
    return this.all().map((t) => {
      const v = t.variantId != null ? byId.get(t.variantId) : undefined;
      const line = t.lineId != null ? snap.lines.get(t.lineId) : undefined;
      const next = v && t.progressM != null ? v.stopPoints.find((s) => s.distanceM > t.progressM! + 5) : undefined;
      return {
        vehicleId: t.vehicleId,
        fleetNumber: t.fleetNumber,
        lineId: t.lineId,
        lineCode: line?.code ?? null,
        direction: t.direction,
        variantId: t.variantId,
        color: v?.color ?? line?.colorOutbound ?? null,
        lat: t.lat,
        lng: t.lng,
        bearing: t.bearing,
        speedKmh: Math.round(t.speedKmh),
        source: t.source,
        delayS: t.delayS != null ? Math.round(t.delayS) : null,
        progressM: t.progressM != null ? Math.round(t.progressM) : null,
        nextStopId: next?.stopId ?? null,
        headsign: v?.headsign ?? null,
        updatedAt: new Date(t.atMs).toISOString(),
      };
    });
  },
};

export { clock };
