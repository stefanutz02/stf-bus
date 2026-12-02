// Planificator de călătorie: rute directe și cu o schimbare, pe rețeaua în vigoare.
// Timpii folosesc același motor ca ETA-urile: autobuze live + orar + trafic.
import type { LngLat, PlanLeg, PlanOption, PlanResult } from '@stfbus/shared';
import { haversine, sliceLine } from '@stfbus/shared';
import { clock } from '../clock';
import { traffic } from './traffic';
import { network, type RuntimeVariant } from './network';
import { tracker } from './tracker';
import { travelTimeS } from './eta';
import { departuresAround, plannedOffsetS } from './schedule';

const WALK_MPS = 1.25;
const WALK_DETOUR = 1.3; // străzile nu sunt în linie dreaptă
const MAX_WALK_M = 750;
const TRANSFER_WALK_M = 250;
const TRANSFER_MIN_S = 60;

interface Place {
  name: string;
  lat: number;
  lng: number;
  stopId?: number;
}

const walkS = (m: number) => (m * WALK_DETOUR) / WALK_MPS;

/** Următoarea trecere a variantei prin stația de la indexul dat, după `afterMs` */
async function nextBoarding(v: RuntimeVariant, idx: number, afterMs: number): Promise<{ at: number; live: boolean } | null> {
  const sp = v.stopPoints[idx];
  let best: { at: number; live: boolean } | null = null;
  const now = clock.nowMs();
  for (const t of tracker.all()) {
    if (t.variantId !== v.id || t.progressM == null || t.progressM > sp.distanceM - 10) continue;
    const at = now + travelTimeS(v, t.progressM, sp.distanceM, now).seconds * 1000;
    if (at >= afterMs && (!best || at < best.at)) best = { at, live: true };
  }
  const offset = plannedOffsetS(v, sp.distanceM) * 1000;
  for (const d of await departuresAround(v.lineId, v.direction, afterMs)) {
    const at = d + offset;
    if (at >= afterMs) {
      if (!best || at < best.at - 60e3) best = { at, live: false };
      break;
    }
  }
  return best;
}

function nearbyStops(snap: Awaited<ReturnType<typeof network.get>>, p: Place, servedIds: Set<number>) {
  const out: { stopId: number; dist: number }[] = [];
  for (const s of snap.stops.values()) {
    if (!s.active || !servedIds.has(s.id)) continue;
    const d = p.stopId === s.id ? 0 : haversine(p.lat, p.lng, s.lat, s.lng);
    if (d <= MAX_WALK_M) out.push({ stopId: s.id, dist: d });
  }
  return out.sort((a, b) => a.dist - b.dist).slice(0, 8);
}

export async function plan(from: Place, to: Place): Promise<PlanResult> {
  const snap = await network.get();
  const now = clock.nowMs();
  const served = new Set(snap.active.flatMap((v) => v.stopPoints.map((s) => s.stopId)));
  const origins = nearbyStops(snap, from, served);
  const dests = nearbyStops(snap, to, served);
  const options: PlanOption[] = [];
  const directDist = haversine(from.lat, from.lng, to.lat, to.lng);

  const stopPlace = (id: number): Place => {
    const s = snap.stops.get(id)!;
    return { name: s.name, lat: s.lat, lng: s.lng, stopId: s.id };
  };
  const walkLeg = (a: Place, b: Place, startMs: number): PlanLeg => {
    const m = haversine(a.lat, a.lng, b.lat, b.lng) * WALK_DETOUR;
    const s = walkS(m / WALK_DETOUR);
    return { kind: 'walk', from: a, to: b, durationS: Math.round(s), distanceM: Math.round(m), departAt: new Date(startMs).toISOString(), arriveAt: new Date(startMs + s * 1000).toISOString(), geometry: [[a.lng, a.lat], [b.lng, b.lat]] };
  };
  const busLeg = (v: RuntimeVariant, i: number, j: number, boardAt: number, live: boolean, waitS: number): PlanLeg => {
    const a = v.stopPoints[i];
    const b = v.stopPoints[j];
    const ride = travelTimeS(v, a.distanceM, b.distanceM, boardAt).seconds;
    return {
      kind: 'bus',
      from: stopPlace(a.stopId),
      to: stopPlace(b.stopId),
      durationS: Math.round(ride),
      distanceM: Math.round(b.distanceM - a.distanceM),
      departAt: new Date(boardAt).toISOString(),
      arriveAt: new Date(boardAt + ride * 1000).toISOString(),
      lineId: v.lineId,
      lineCode: v.line.code,
      color: v.color,
      direction: v.direction,
      headsign: v.headsign,
      variantId: v.id,
      stopsCount: j - i,
      waitS: Math.round(waitS),
      live,
      geometry: sliceLine(v.geometry, a.distanceM, b.distanceM, v.cum) as LngLat[],
    };
  };
  const finish = (legs: PlanLeg[]): PlanOption => {
    const departAt = legs[0].departAt;
    const arriveAt = legs[legs.length - 1].arriveAt;
    return {
      id: legs.filter((l) => l.kind === 'bus').map((l) => `${l.variantId}@${l.from.stopId}-${l.to.stopId}`).join('|'),
      transfers: Math.max(0, legs.filter((l) => l.kind === 'bus').length - 1),
      totalS: Math.round((Date.parse(arriveAt) - now) / 1000),
      walkM: legs.filter((l) => l.kind === 'walk').reduce((s, l) => s + l.distanceM, 0),
      departAt,
      arriveAt,
      legs: legs.filter((l) => l.kind === 'bus' || l.distanceM > 15),
    };
  };

  // indexul fiecărei stații pe fiecare variantă
  const idxOf = new Map<number, Map<number, number>>();
  for (const v of snap.active) idxOf.set(v.id, new Map(v.stopPoints.map((s, i) => [s.stopId, i])));
  const destBy = new Map(dests.map((d) => [d.stopId, d.dist]));

  // ── Rute directe
  for (const v of snap.active) {
    const idx = idxOf.get(v.id)!;
    let best: PlanOption | null = null;
    for (const o of origins) {
      const i = idx.get(o.stopId);
      if (i == null) continue;
      for (let j = i + 1; j < v.stopPoints.length; j++) {
        const dd = destBy.get(v.stopPoints[j].stopId);
        if (dd == null) continue;
        const w1 = walkLeg(from, stopPlace(o.stopId), now);
        const atStop = Date.parse(w1.arriveAt);
        const board = await nextBoarding(v, i, atStop);
        if (!board) continue;
        const bl = busLeg(v, i, j, board.at, board.live, (board.at - atStop) / 1000);
        const w2 = walkLeg(stopPlace(v.stopPoints[j].stopId), to, Date.parse(bl.arriveAt));
        const opt = finish([w1, bl, w2]);
        if (!best || opt.arriveAt < best.arriveAt) best = opt;
      }
    }
    if (best) options.push(best);
  }

  // ── Cu o schimbare
  const byStopVariants = new Map<number, { v: RuntimeVariant; idx: number }[]>();
  for (const v of snap.active) v.stopPoints.forEach((s, i) => byStopVariants.set(s.stopId, [...(byStopVariants.get(s.stopId) ?? []), { v, idx: i }]));
  const stopList = [...snap.stops.values()].filter((s) => s.active && served.has(s.id));

  for (const A of snap.active) {
    const idxA = idxOf.get(A.id)!;
    for (const o of origins.slice(0, 4)) {
      const i = idxA.get(o.stopId);
      if (i == null) continue;
      const w1 = walkLeg(from, stopPlace(o.stopId), now);
      const atStop = Date.parse(w1.arriveAt);
      const boardA = await nextBoarding(A, i, atStop);
      if (!boardA) continue;
      for (let k = i + 1; k < A.stopPoints.length; k++) {
        const X = snap.stops.get(A.stopPoints[k].stopId)!;
        if (destBy.has(X.id)) continue; // ar fi o rută directă
        for (const Y of stopList) {
          const tw = X.id === Y.id ? 0 : haversine(X.lat, X.lng, Y.lat, Y.lng);
          if (tw > TRANSFER_WALK_M) continue;
          for (const { v: B, idx: m } of byStopVariants.get(Y.id) ?? []) {
            if (B.lineId === A.lineId) continue;
            for (let n = m + 1; n < B.stopPoints.length; n++) {
              if (!destBy.has(B.stopPoints[n].stopId)) continue;
              const legA = busLeg(A, i, k, boardA.at, boardA.live, (boardA.at - atStop) / 1000);
              const wT = walkLeg(stopPlace(X.id), stopPlace(Y.id), Date.parse(legA.arriveAt));
              const readyAt = Date.parse(wT.arriveAt) + TRANSFER_MIN_S * 1000;
              const boardB = await nextBoarding(B, m, readyAt);
              if (!boardB) continue;
              const legB = busLeg(B, m, n, boardB.at, boardB.live, (boardB.at - Date.parse(wT.arriveAt)) / 1000);
              const w2 = walkLeg(stopPlace(B.stopPoints[n].stopId), to, Date.parse(legB.arriveAt));
              options.push(finish([w1, legA, wT, legB, w2]));
              break;
            }
          }
        }
      }
    }
  }

  // ── Doar pe jos, dacă e aproape
  if (directDist < 1200) {
    const w = walkLeg(from, to, now);
    options.push({ id: 'walk', transfers: 0, totalS: w.durationS, walkM: w.distanceM, departAt: w.departAt, arriveAt: w.arriveAt, legs: [w] });
  }

  // cele mai bune, fără duplicate de combinație de linii; ruta directă e preferată la egalitate
  const score = (o: PlanOption) => Date.parse(o.arriveAt) + o.transfers * 4 * 60e3 + o.walkM * 300;
  const seen = new Set<string>();
  const ranked = options
    .sort((a, b) => score(a) - score(b))
    .filter((o) => {
      const key = o.legs.filter((l) => l.kind === 'bus').map((l) => l.lineCode).join('>') || 'walk';
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 5);

  return {
    from: { name: from.name, lat: from.lat, lng: from.lng },
    to: { name: to.name, lat: to.lat, lng: to.lng },
    options: ranked,
    liveTraffic: traffic.isLive(),
    note: ranked.length === 0 ? (origins.length === 0 ? 'Nu există nicio stație deservită la mai puțin de 750 m de punctul de plecare.' : dests.length === 0 ? 'Nu există nicio stație deservită la mai puțin de 750 m de destinație.' : 'Nu am găsit o legătură directă sau cu o singură schimbare.') : null,
  };
}
