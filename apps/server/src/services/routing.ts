// Rutare pe străzi prin punctele date, în ordine.
//  1. OpenRouteService (cu cheie) – singurul care știe `avoid_polygons`, necesar pentru devieri;
//  2. OSRM public (fără cheie) – doar rutare normală; pentru devieri încercăm rutele alternative;
//  3. linii drepte – ultimă rezervă, marcată clar în UI.
import type { LngLat } from '@stfbus/shared';
import { cumulativeDistances, lineIntersectsPolygon, projectOnLine, bearingDeg } from '@stfbus/shared';
import { config } from '../config';

export interface RouteResult {
  geometry: LngLat[];
  distanceM: number;
  durationS: number;
  provider: 'openrouteservice' | 'osrm' | 'valhalla' | 'straight';
  warning?: string;
}

export interface RouteOptions {
  /** inele exterioare ale poligoanelor de evitat */
  avoid?: LngLat[][];
  allowStraightFallback?: boolean;
}

const ORS_MAX = 45;
const OSRM_MAX = 25;

function chunks(points: LngLat[], size: number): LngLat[][] {
  if (points.length <= size) return [points];
  const out: LngLat[][] = [];
  for (let i = 0; i < points.length - 1; i += size - 1) out.push(points.slice(i, Math.min(points.length, i + size)));
  return out;
}

function join(parts: RouteResult[]): Omit<RouteResult, 'provider'> {
  const geometry: LngLat[] = [];
  let distanceM = 0;
  let durationS = 0;
  for (const p of parts) {
    geometry.push(...(geometry.length ? p.geometry.slice(1) : p.geometry));
    distanceM += p.distanceM;
    durationS += p.durationS;
  }
  return { geometry, distanceM, durationS };
}

async function fetchJson(url: string, init?: RequestInit, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* răspuns non-JSON */
    }
    if (!res.ok) {
      const msg = (body as { error?: { message?: string } | string })?.error;
      throw new Error(typeof msg === 'string' ? msg : msg?.message || `HTTP ${res.status}`);
    }
    return body;
  } finally {
    clearTimeout(t);
  }
}

async function ors(points: LngLat[], avoid?: LngLat[][]): Promise<RouteResult> {
  const parts: RouteResult[] = [];
  for (const chunk of chunks(points, ORS_MAX)) {
    const body: Record<string, unknown> = {
      coordinates: chunk,
      instructions: false,
      // fiecare stație se „lipește” de cea mai apropiată stradă (max. 150 m)
      radiuses: chunk.map(() => 150),
    };
    if (avoid?.length) {
      body.options = {
        avoid_polygons:
          avoid.length === 1
            ? { type: 'Polygon', coordinates: [avoid[0]] }
            : { type: 'MultiPolygon', coordinates: avoid.map((r) => [r]) },
      };
    }
    const json = (await fetchJson('https://api.openrouteservice.org/v2/directions/driving-car/geojson', {
      method: 'POST',
      headers: { Authorization: config.orsKey, 'Content-Type': 'application/json', Accept: 'application/geo+json' },
      body: JSON.stringify(body),
    })) as { features: { geometry: { coordinates: LngLat[] }; properties: { summary: { distance: number; duration: number } } }[] };
    const f = json.features[0];
    parts.push({
      geometry: f.geometry.coordinates.map(([x, y]) => [x, y] as LngLat),
      distanceM: f.properties.summary.distance ?? 0,
      durationS: f.properties.summary.duration ?? 0,
      provider: 'openrouteservice',
    });
  }
  return { ...join(parts), provider: 'openrouteservice' };
}

async function osrmRaw(points: LngLat[], alternatives = false) {
  const coords = points.map(([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`).join(';');
  const json = (await fetchJson(
    `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false${alternatives ? '&alternatives=3' : ''}`,
    { headers: { 'User-Agent': config.nominatimUserAgent } },
  )) as { code: string; routes: { geometry: { coordinates: LngLat[] }; distance: number; duration: number }[] };
  if (json.code !== 'Ok' || !json.routes.length) throw new Error('OSRM nu a găsit o rută.');
  return json.routes;
}

/**
 * Ocolire fără OpenRouteService: tronson cu tronson; unde tronsonul intră în zonă încercăm
 * rutele alternative OSRM, apoi trecerea prin colțurile zonei (lărgite cu ~150 m).
 */
async function osrmAvoiding(points: LngLat[], avoid: LngLat[][]): Promise<RouteResult> {
  const clear = (g: LngLat[]) => avoid.every((ring) => !lineIntersectsPolygon(g, ring).hit);
  const parts: RouteResult[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const routes = await osrmRaw([a, b], true);
    let best = routes.find((r) => clear(r.geometry.coordinates));
    if (!best) {
      const candidates: typeof routes = [];
      for (const ring of avoid) {
        const [w, s, e, n] = bboxOfRing(ring);
        const padLng = 150 / (111320 * Math.cos((s * Math.PI) / 180));
        const padLat = 150 / 110540;
        const corners: LngLat[] = [[w - padLng, s - padLat], [e + padLng, s - padLat], [e + padLng, n + padLat], [w - padLng, n + padLat]];
        for (const c of corners) {
          try {
            const r = (await osrmRaw([a, c, b]))[0];
            if (clear(r.geometry.coordinates)) candidates.push(r);
          } catch {
            /* colț inaccesibil */
          }
        }
      }
      best = candidates.sort((x, y) => x.distance - y.distance)[0];
    }
    if (!best) throw new Error('Nu am găsit o ocolire fără OpenRouteService. Adaugă ORS_API_KEY pentru devieri.');
    parts.push({ geometry: best.geometry.coordinates, distanceM: best.distance, durationS: best.duration, provider: 'osrm' });
  }
  return { ...join(parts), provider: 'osrm' };
}

/** Decodor pentru polilinii codificate (precizie 6, formatul Valhalla) */
function decodePolyline6(str: string): LngLat[] {
  const out: LngLat[] = [];
  let index = 0, lat = 0, lng = 0;
  while (index < str.length) {
    for (const which of [0, 1]) {
      let result = 0, shift = 0, b: number;
      do {
        b = str.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta;
      else lng += delta;
    }
    out.push([lng / 1e6, lat / 1e6]);
  }
  return out;
}

/**
 * Valhalla public (FOSSGIS, fără cheie) – profil „bus” și `exclude_polygons`.
 * Folosit pentru devieri când lipsește cheia OpenRouteService. Respectăm „fair use”:
 * doar la analiza unei devieri, nu în timp real.
 */
async function valhalla(points: LngLat[], avoid: LngLat[][]): Promise<RouteResult> {
  const parts: RouteResult[] = [];
  for (const chunk of chunks(points, 20)) {
    const json = (await fetchJson('https://valhalla1.openstreetmap.de/route', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'User-Agent': config.nominatimUserAgent },
      body: JSON.stringify({
        locations: chunk.map(([lon, lat]) => ({ lat, lon, type: 'break' })),
        costing: 'bus',
        exclude_polygons: avoid,
        directions_options: { units: 'kilometers' },
        directions_type: 'none',
      }),
    })) as { trip: { legs: { shape: string; summary: { length: number; time: number } }[] } };
    for (const leg of json.trip.legs) {
      parts.push({ geometry: decodePolyline6(leg.shape), distanceM: leg.summary.length * 1000, durationS: leg.summary.time, provider: 'osrm' });
    }
  }
  return { ...join(parts), provider: 'valhalla' };
}

function bboxOfRing(ring: LngLat[]): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of ring) {
    w = Math.min(w, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y);
  }
  return [w, s, e, n];
}

async function osrm(points: LngLat[], avoid?: LngLat[][]): Promise<RouteResult> {
  if (avoid?.length) return osrmAvoiding(points, avoid);
  const parts: RouteResult[] = [];
  for (const chunk of chunks(points, OSRM_MAX)) {
    const coords = chunk.map(([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`).join(';');
    const alt = avoid?.length && chunk.length === 2 ? '&alternatives=3' : '';
    const json = (await fetchJson(
      `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false${alt}`,
      { headers: { 'User-Agent': config.nominatimUserAgent } },
    )) as { code: string; routes: { geometry: { coordinates: LngLat[] }; distance: number; duration: number }[] };
    if (json.code !== 'Ok' || !json.routes.length) throw new Error('OSRM nu a găsit o rută.');
    // pentru devieri fără ORS: alegem prima alternativă care nu intră în zonele închise
    const ok = avoid?.length
      ? json.routes.find((r) => avoid.every((ring) => !lineIntersectsPolygon(r.geometry.coordinates, ring).hit))
      : json.routes[0];
    if (!ok) throw new Error('Fără cheie OpenRouteService nu se poate ocoli zona închisă pe acest tronson.');
    parts.push({ geometry: ok.geometry.coordinates, distanceM: ok.distance, durationS: ok.duration, provider: 'osrm' });
  }
  return { ...join(parts), provider: 'osrm' };
}

function straight(points: LngLat[]): RouteResult {
  const cum = cumulativeDistances(points);
  const d = cum[cum.length - 1] ?? 0;
  return {
    geometry: points,
    distanceM: d,
    durationS: d / (config.refSpeedKmh / 3.6),
    provider: 'straight',
    warning: 'Serviciul de rutare nu a răspuns: traseul e desenat în linii drepte între stații.',
  };
}

export async function routeThrough(points: LngLat[], opts: RouteOptions = {}): Promise<RouteResult> {
  if (points.length < 2) throw new Error('Un traseu are nevoie de cel puțin două stații.');
  const errors: string[] = [];
  if (config.orsKey) {
    try {
      return await ors(points, opts.avoid);
    } catch (e) {
      errors.push(`OpenRouteService: ${(e as Error).message}`);
    }
  }
  if (opts.avoid?.length) {
    try {
      const r = await valhalla(points, opts.avoid);
      if (opts.avoid.every((ring) => !lineIntersectsPolygon(r.geometry, ring).hit)) {
        if (!config.orsKey) r.warning = 'Ocolire calculată cu Valhalla (FOSSGIS), fără cheie OpenRouteService. Verifică traseul pe hartă.';
        return r;
      }
      errors.push('Valhalla: ruta încă trece prin zonă.');
    } catch (e) {
      errors.push(`Valhalla: ${(e as Error).message}`);
    }
  }
  try {
    const r = await osrm(points, opts.avoid);
    if (opts.avoid?.length && !config.orsKey) r.warning = 'Ocolire calculată fără OpenRouteService (rute alternative OSRM). Verifică traseul pe hartă.';
    return r;
  } catch (e) {
    errors.push(`OSRM: ${(e as Error).message}`);
  }
  if (opts.allowStraightFallback && !opts.avoid?.length) return straight(points);
  throw new Error(errors.join(' · '));
}

/**
 * Distanța fiecărei stații de-a lungul traseului. Căutăm monoton înainte,
 * ca o stație care apare pe ambele părți ale unei bucle să fie plasată corect.
 */
export function stopDistancesAlong(geometry: LngLat[], stops: LngLat[]): { distanceM: number; offsetM: number; bearing: number }[] {
  const cum = cumulativeDistances(geometry);
  const out: { distanceM: number; offsetM: number; bearing: number }[] = [];
  let from = 0;
  for (const s of stops) {
    // fereastră de căutare: de la ultima stație înainte; dacă e prea departe, căutăm global
    let p = projectOnLine(geometry, s, cum, from);
    if (p.offset > 120) {
      const g = projectOnLine(geometry, s, cum, 0);
      if (g.offset < p.offset - 50) p = g;
    }
    out.push({ distanceM: p.along, offsetM: p.offset, bearing: p.bearing });
    from = p.segIndex;
  }
  return out;
}

export { bearingDeg };
