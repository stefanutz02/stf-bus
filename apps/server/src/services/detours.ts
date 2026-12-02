// Devieri: zonă închisă → liniile afectate → rută ocolitoare → aprobare → revenire automată.
//
// Regula: la deviere NU se creează stații noi. Autobuzul ocolește stațiile suspendate (cele din
// zona închisă) și oprește doar în stații care există deja: stațiile proprii rămase în afara zonei
// și, opțional, stațiile existente aflate pe ruta ocolitoare (în sensul de mers), aprobate de admin.
import type { Direction, LngLat, ViaPoint } from '@stfbus/shared';
import { angleDiff, bearingDeg, cumulativeDistances, distanceToPolygon, lineIntersectsPolygon, pointInPolygon, projectOnLine } from '@stfbus/shared';
import { prisma, parseJson } from '../db';
import { clock } from '../clock';
import { network } from './network';
import { routeThrough } from './routing';
import { waypoints, computeVariantGeometry } from './variantGeometry';

/** Marja în jurul zonei: stațiile mai aproape de atât de zona închisă se suspendă */
const STOP_MARGIN_M = 20;
/** O stație existentă e „pe ruta ocolitoare” dacă e la cel mult atâția metri de ea */
const ON_ROUTE_M = 25;

export interface StopRef {
  id: number;
  name: string;
  code: string;
  lat: number;
  lng: number;
}

export interface ExistingStopOnDetour extends StopRef {
  alongM: number;
  /** liniile care o deservesc deja (informativ) */
  servedBy: string[];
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
  suspendedStops: StopRef[];
  /** stații existente pe porțiunea ocolitoare, propuse ca opriri */
  stopsOnDetour: ExistingStopOnDetour[];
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

/** „Lărgește” un traseu de stradă într-un poligon îngust (închidere de tronson) */
export function bufferLine(line: LngLat[], widthM = 18): LngLat[] {
  const left: LngLat[] = [];
  const right: LngLat[] = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const brg = (bearingDeg(a, b) * Math.PI) / 180;
    const [x, y] = line[i];
    const kx = 111320 * Math.cos((y * Math.PI) / 180);
    const dx = (Math.cos(brg) * widthM) / kx; // perpendiculara pe direcția de mers
    const dy = (-Math.sin(brg) * widthM) / 110540;
    left.push([x - dx, y - dy]);
    right.push([x + dx, y + dy]);
  }
  const ring = [...left, ...right.reverse()];
  ring.push(ring[0]);
  return ring;
}

const ref = (s: { id: number; name: string; code: string; lat: number; lng: number }): StopRef => ({ id: s.id, name: s.name, code: s.code, lat: s.lat, lng: s.lng });

export async function analyzeClosure(closureId: number): Promise<DetourProposal> {
  const closure = await prisma.closure.findUniqueOrThrow({ where: { id: closureId } });
  const ring = ringOf(closure.geometry);
  const snap = await network.get();
  // analizăm variantele NORMALE active (devierile se construiesc pornind de la ele)
  const normals = snap.allVariants.filter((v) => v.kind === 'NORMAL' && v.status === 'ACTIVE' && v.geometry && v.geometry.length > 1);
  const affected: AffectedVariant[] = [];

  // ce linii deservesc fiecare stație (pentru informare)
  const servedBy = new Map<number, Set<string>>();
  for (const v of snap.active) {
    for (const s of v.stopPoints) servedBy.set(s.stopId, (servedBy.get(s.stopId) ?? new Set()).add(v.line.code));
  }

  for (const v of normals) {
    const geom = v.geometry!;
    if (!lineIntersectsPolygon(geom, ring).hit) continue;
    const line = snap.lines.get(v.lineId);
    if (!line) continue;
    const stops = v.stops.map((s) => ({ ...s, stop: snap.stops.get(s.stopId)! })).filter((s) => s.stop);
    const suspended = stops.filter((s) => distanceToPolygon([s.stop.lng, s.stop.lat], ring) <= STOP_MARGIN_M);
    const suspendedIds = new Set(suspended.map((s) => s.stopId));
    const kept = stops.filter((s) => !suspendedIds.has(s.stopId));
    const vias = v.viaPoints.filter((p) => !pointInPolygon([p.lng, p.lat], ring));

    const out: AffectedVariant = {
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
      suspendedStops: suspended.map((s) => ref(s.stop)),
      stopsOnDetour: [],
      provider: null,
      warning: null,
      error: null,
    };

    if (kept.length < 2) {
      out.error = 'Aproape toate stațiile liniei sunt în zona închisă – linia trebuie suspendată, nu deviată.';
      affected.push(out);
      continue;
    }
    // indexul punctelor de trecere se raportează la lista de stații păstrate
    const keptIndex = (origIdx: number) => Math.max(0, kept.filter((k) => k.seq <= origIdx).length - 1);
    const remappedVias: ViaPoint[] = vias.map((p) => ({ ...p, afterIndex: keptIndex(p.afterIndex) }));
    try {
      const r = await routeThrough(waypoints(kept.map((s) => [s.stop.lng, s.stop.lat] as LngLat), remappedVias), { avoid: [ring] });
      if (lineIntersectsPolygon(r.geometry, ring).hit) throw new Error('Nu există o rută care să ocolească complet zona.');
      out.detourGeometry = r.geometry;
      out.detourLengthM = r.distanceM;
      out.provider = r.provider;
      out.warning = r.warning ?? null;

      // stații EXISTENTE aflate pe porțiunea nouă a rutei, în sensul de mers
      const ownIds = new Set(stops.map((s) => s.stopId));
      const cum = cumulativeDistances(r.geometry);
      const normalCum = cumulativeDistances(geom);
      for (const st of snap.stops.values()) {
        if (!st.active || st.isTemporary || ownIds.has(st.id)) continue;
        const pt: LngLat = [st.lng, st.lat];
        if (distanceToPolygon(pt, ring) <= STOP_MARGIN_M) continue;
        const p = projectOnLine(r.geometry, pt, cum);
        if (p.offset > ON_ROUTE_M) continue;
        if (st.bearing != null && angleDiff(st.bearing, p.bearing) > 60) continue; // stația e pe sensul opus
        if (projectOnLine(geom, pt, normalCum).offset < 30) continue; // e pe traseul normal, nu pe ocolire
        out.stopsOnDetour.push({ ...ref(st), alongM: Math.round(p.along), servedBy: [...(servedBy.get(st.id) ?? [])] });
      }
      out.stopsOnDetour.sort((a, b) => a.alongM - b.alongM);
    } catch (e) {
      out.error = (e as Error).message;
    }
    affected.push(out);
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
  /** stațiile existente de pe ruta ocolitoare în care oprește autobuzul */
  extraStopIds: number[];
}

/** Aplică devierile aprobate: variante DETOUR active pe intervalul închiderii, doar cu stații existente */
export async function applyClosure(closureId: number, choices: ApplyChoice[]) {
  const closure = await prisma.closure.findUniqueOrThrow({ where: { id: closureId } });
  const proposal = proposals.get(closureId) ?? (await analyzeClosure(closureId));
  const ring = ringOf(closure.geometry);
  const created: number[] = [];

  for (const choice of choices) {
    const a = proposal.affected.find((x) => x.variantId === choice.variantId);
    if (!a || a.error || !a.detourGeometry) continue;
    const base = await prisma.routeVariant.findUniqueOrThrow({ where: { id: a.variantId }, include: { stops: { include: { stop: true }, orderBy: { seq: 'asc' } } } });
    const suspendedIds = new Set(a.suspendedStops.map((s) => s.id));
    const allowedExtra = new Set(a.stopsOnDetour.map((s) => s.id));
    const extra = await prisma.stop.findMany({ where: { id: { in: choice.extraStopIds.filter((id) => allowedExtra.has(id)) } } });

    // ordinea opririlor = ordinea pe ruta ocolitoare
    const cum = cumulativeDistances(a.detourGeometry);
    let from = 0;
    const kept = base.stops
      .filter((s) => !suspendedIds.has(s.stopId))
      .map((s) => {
        const p = projectOnLine(a.detourGeometry!, [s.stop.lng, s.stop.lat], cum, from);
        from = p.segIndex;
        return { stopId: s.stopId, along: p.along };
      });
    const extras = extra.map((s) => ({ stopId: s.id, along: projectOnLine(a.detourGeometry!, [s.lng, s.lat], cum).along }));
    const ordered = [...kept, ...extras].sort((x, y) => x.along - y.along).map((x) => x.stopId);

    // o deviere anterioară pentru aceeași închidere și variantă se arhivează
    await prisma.routeVariant.updateMany({ where: { closureId, baseVariantId: a.variantId, status: 'ACTIVE' }, data: { status: 'ARCHIVED' } });
    const detour = await prisma.routeVariant.create({
      data: {
        lineId: base.lineId,
        direction: base.direction,
        kind: 'DETOUR',
        status: 'ACTIVE',
        reason: closure.reason || closure.name,
        validFrom: closure.validFrom,
        validTo: closure.validTo,
        closureId,
        baseVariantId: base.id,
        suspendedStopIds: JSON.stringify([...suspendedIds]),
        // ruta ocolitoare o stabilește motorul de rutare (evitând zona), fără punctele de trecere ale traseului normal
        viaPoints: '[]',
        stops: { create: ordered.map((stopId, seq) => ({ stopId, seq })) },
      },
    });
    try {
      await computeVariantGeometry(detour.id, { avoid: [ring] });
    } catch {
      // rezervă: geometria propusă la analiză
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
  await prisma.routeVariant.updateMany({
    where: { closureId, kind: 'DETOUR', status: 'ACTIVE' },
    data: { status: status === 'EXPIRED' ? 'EXPIRED' : 'ARCHIVED' },
  });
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
