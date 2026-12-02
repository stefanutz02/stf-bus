// Motorul ETA.
//
// Pentru fiecare autobuz urmărit: timpul până la stație = Σ (lungime segment / viteză ajustată la
// trafic) + staționarea în stațiile intermediare. Viteza pe segment = viteza de referință ×
// factorul de trafic (TomTom live sau profil orar), corectată ușor cu viteza observată a
// autobuzului. Rezultatul se netezește în timp (fără salturi de la o secundă la alta) și se
// compară cu orarul ca să afișăm întârzierea. Cursele fără autobuz pe traseu apar „din orar”.
import type { ArrivalDto, DetourNoticeDto, StopArrivalsDto } from '@stfbus/shared';
import { config } from '../config';
import { clock } from '../clock';
import { bus } from '../events';
import { network, type RuntimeVariant } from './network';
import { tracker, type Track } from './tracker';
import { traffic } from './traffic';
import { departuresAround, plannedOffsetS, refSpeedMps } from './schedule';

const HORIZON_MS = 2 * 3600e3;
const SEGMENT_M = 100;

/** Timpul de parcurs (s) pe variantă între două distanțe, la momentul `atMs` */
export function travelTimeS(v: RuntimeVariant, fromM: number, toM: number, atMs: number, observedRatio = 1): { seconds: number; live: boolean } {
  if (toM <= fromM) return { seconds: 0, live: traffic.isLive() };
  let t = 0;
  let live = true;
  const at = new Date(atMs);
  for (let d = fromM; d < toM; d += SEGMENT_M) {
    const len = Math.min(SEGMENT_M, toM - d);
    const f = traffic.factor(v.id, d + len / 2, at);
    if (!f.live) live = false;
    t += len / Math.max(1.2, refSpeedMps() * f.factor * observedRatio);
  }
  let stops = 0;
  for (const s of v.stopPoints) if (s.distanceM > fromM + 15 && s.distanceM < toM - 1) stops++;
  return { seconds: t + stops * config.dwellSeconds, live };
}

// netezire: momentul estimat anterior pentru (vehicul, stație)
const smoothed = new Map<string, { atMs: number; computedAt: number }>();

function smooth(key: string, rawAtMs: number, nowMs: number): number {
  const prev = smoothed.get(key);
  let out = rawAtMs;
  if (prev && Math.abs(prev.atMs - rawAtMs) < 5 * 60e3 && nowMs - prev.computedAt < 60e3) {
    out = prev.atMs * 0.7 + rawAtMs * 0.3;
  }
  smoothed.set(key, { atMs: out, computedAt: nowMs });
  return out;
}
setInterval(() => {
  const cut = clock.nowMs() - 10 * 60e3;
  for (const [k, v] of smoothed) if (v.computedAt < cut) smoothed.delete(k);
}, 60e3).unref();
// trafic nou → estimările se pot schimba mai repede (nu netezim prea agresiv)
bus.on('traffic:updated', () => {
  for (const v of smoothed.values()) v.computedAt = 0;
});

/** cât de repede merge autobuzul față de modelul nostru (0.75 – 1.25), din viteza medie observată */
function observedRatio(t: Track, v: RuntimeVariant, nowMs: number): number {
  if (t.avgSpeedMps == null || t.avgSpeedMps < 0.5) return 1;
  const model = refSpeedMps() * traffic.factor(v.id, t.progressM ?? 0, new Date(nowMs)).factor;
  // viteza medie include opririle în stații: o comparăm cu modelul, cu o pondere mică
  const r = t.avgSpeedMps / (model * 0.8);
  return Math.max(0.75, Math.min(1.25, 1 + (r - 1) * 0.3));
}

export async function arrivalsForStop(stopId: number, limit = 14): Promise<StopArrivalsDto> {
  const snap = await network.get();
  const now = clock.nowMs();
  const tracks = tracker.all();
  const arrivals: ArrivalDto[] = [];
  const detours: DetourNoticeDto[] = [];

  for (const v of snap.active) {
    const sp = v.stopPoints.find((s) => s.stopId === stopId);
    const suspended = v.suspendedStopIds.includes(stopId);
    if (v.kind === 'DETOUR' && (sp || suspended || v.stops.some((s) => s.stopId === stopId))) {
      detours.push({ variantId: v.id, lineId: v.lineId, lineCode: v.line.code, direction: v.direction, reason: v.reason, validTo: v.validTo, stopSuspended: suspended });
    }
    if (!sp) continue;
    // ultima stație a cursei nu e „sosire spre ceva” – nu o afișăm ca plecare
    const isTerminus = sp.seq === v.stopPoints[v.stopPoints.length - 1]?.seq && v.stopPoints.length > 1;
    if (isTerminus) continue;

    const coveredDeps = new Set<number>();
    for (const t of tracks) {
      if (t.variantId !== v.id || t.progressM == null) continue;
      if (t.progressM > sp.distanceM - 10) {
        if (t.schedDepMs != null) coveredDeps.add(t.schedDepMs);
        continue;
      }
      const tt = travelTimeS(v, t.progressM, sp.distanceM, now, observedRatio(t, v, now));
      // autobuz încă la capăt, înainte de plecare: pleacă cel mai devreme la ora din orar
      let base = now;
      let schedDep = t.schedDepMs;
      if (t.progressM < 30 && t.speedKmh < 2) {
        const deps = await departuresAround(v.lineId, v.direction, now);
        const next = deps.find((d) => d >= now - 60e3 && !coveredDeps.has(d));
        if (next != null) {
          base = Math.max(now, next);
          schedDep ??= next;
        }
      }
      const etaAt = smooth(`${t.vehicleId}:${stopId}`, base + tt.seconds * 1000, now);
      const scheduledAt = schedDep != null ? schedDep + plannedOffsetS(v, sp.distanceM) * 1000 : null;
      if (schedDep != null) coveredDeps.add(schedDep);
      arrivals.push({
        key: `v${t.vehicleId}-${v.id}`,
        lineId: v.lineId,
        lineCode: v.line.code,
        color: v.color,
        direction: v.direction,
        variantId: v.id,
        headsign: v.headsign,
        etaAt: new Date(etaAt).toISOString(),
        etaS: Math.max(0, Math.round((etaAt - now) / 1000)),
        scheduledAt: scheduledAt != null ? new Date(scheduledAt).toISOString() : null,
        delayS: scheduledAt != null ? Math.round((etaAt - scheduledAt) / 1000) : null,
        live: true,
        vehicleId: t.vehicleId,
        fleetNumber: t.fleetNumber,
        isDetour: v.kind === 'DETOUR',
        liveTraffic: tt.live,
      });
    }

    // cursele din orar fără autobuz urmărit
    const offset = plannedOffsetS(v, sp.distanceM) * 1000;
    for (const dep of await departuresAround(v.lineId, v.direction, now)) {
      if (coveredDeps.has(dep)) continue;
      const at = dep + offset;
      if (at < now - 30e3 || at > now + HORIZON_MS) continue;
      arrivals.push({
        key: `s${v.id}-${dep}`,
        lineId: v.lineId,
        lineCode: v.line.code,
        color: v.color,
        direction: v.direction,
        variantId: v.id,
        headsign: v.headsign,
        etaAt: new Date(at).toISOString(),
        etaS: Math.max(0, Math.round((at - now) / 1000)),
        scheduledAt: new Date(at).toISOString(),
        delayS: null,
        live: false,
        vehicleId: null,
        fleetNumber: null,
        isDetour: v.kind === 'DETOUR',
        liveTraffic: false,
      });
    }
  }

  // anunțuri și pentru liniile normale care ocolesc stația (stația lipsește din deviere)
  for (const d of snap.allVariants) {
    if (d.kind !== 'DETOUR' || d.status !== 'ACTIVE') continue;
    if (!snap.active.some((a) => a.id === d.id)) continue;
    if (detours.some((x) => x.variantId === d.id)) continue;
    const base = snap.allVariants.find((b) => b.id === d.baseVariantId);
    if (base?.stops.some((s) => s.stopId === stopId)) {
      const line = snap.lines.get(d.lineId);
      detours.push({ variantId: d.id, lineId: d.lineId, lineCode: line?.code ?? '', direction: d.direction, reason: d.reason, validTo: d.validTo, stopSuspended: true });
    }
  }

  // o cursă din orar foarte aproape de un autobuz live pe aceeași variantă e chiar cursa lui
  const liveRows = arrivals.filter((a) => a.live);
  const deduped = arrivals.filter(
    (a) => a.live || !liveRows.some((l) => l.variantId === a.variantId && Math.abs(Date.parse(l.etaAt) - Date.parse(a.etaAt)) < 150e3),
  );
  arrivals.length = 0;
  arrivals.push(...deduped);
  arrivals.sort((a, b) => a.etaS - b.etaS);
  return {
    stopId,
    generatedAt: new Date(now).toISOString(),
    arrivals: arrivals.slice(0, limit),
    detours,
    trafficLive: traffic.isLive(),
  };
}
