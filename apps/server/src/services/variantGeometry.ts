import type { LngLat, ViaPoint } from '@stfbus/shared';
import { prisma, parseJson } from '../db';
import { routeThrough, stopDistancesAlong, type RouteResult } from './routing';
import { network } from './network';

/** Punctele de rutare: stațiile în ordine, cu punctele de trecere inserate după indexul lor */
export function waypoints(stops: LngLat[], vias: ViaPoint[]): LngLat[] {
  const out: LngLat[] = [];
  stops.forEach((s, i) => {
    out.push(s);
    for (const v of vias.filter((v) => v.afterIndex === i)) out.push([v.lng, v.lat]);
  });
  return out;
}

/**
 * Recalculează geometria unei variante și distanțele stațiilor pe traseu.
 * Stațiile fără direcție de mers primesc automat direcția străzii în acel punct.
 */
export async function computeVariantGeometry(variantId: number, opts: { avoid?: LngLat[][] } = {}): Promise<RouteResult> {
  const v = await prisma.routeVariant.findUniqueOrThrow({
    where: { id: variantId },
    include: { stops: { include: { stop: true }, orderBy: { seq: 'asc' } } },
  });
  const suspended = new Set(parseJson<number[]>(v.suspendedStopIds, []));
  const routed = v.stops.filter((s) => !suspended.has(s.stopId));
  if (routed.length < 2) throw new Error('Adaugă cel puțin două stații în ordinea în care trece autobuzul.');
  const stopPts = routed.map((s) => [s.stop.lng, s.stop.lat] as LngLat);
  const vias = parseJson<ViaPoint[]>(v.viaPoints, []);
  const result = await routeThrough(waypoints(stopPts, vias), { avoid: opts.avoid, allowStraightFallback: true });

  const all = v.stops.map((s) => [s.stop.lng, s.stop.lat] as LngLat);
  const dists = stopDistancesAlong(result.geometry, all);
  await prisma.$transaction([
    prisma.routeVariant.update({
      where: { id: v.id },
      data: {
        geometry: JSON.stringify(result.geometry.map(([x, y]) => [+x.toFixed(6), +y.toFixed(6)])),
        lengthM: result.distanceM,
        durationS: result.durationS,
        routingProvider: result.provider,
      },
    }),
    ...v.stops.map((s, i) =>
      prisma.routeVariantStop.update({ where: { id: s.id }, data: { distanceM: Math.round(dists[i].distanceM) } }),
    ),
    // direcția de mers dedusă din traseu, doar unde adminul n-a setat-o
    ...v.stops
      .map((s, i) => ({ s, d: dists[i] }))
      .filter(({ s, d }) => s.stop.bearing == null && d.offsetM < 60)
      .map(({ s, d }) => prisma.stop.update({ where: { id: s.stopId }, data: { bearing: Math.round(d.bearing) } })),
  ]);
  network.invalidate('geometry');
  return result;
}
