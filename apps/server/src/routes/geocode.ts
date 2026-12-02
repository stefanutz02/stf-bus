// Căutare destinații: întâi stațiile proprii, apoi Nominatim (OpenStreetMap), limitat la
// Piatra Neamț. Respectăm politica Nominatim: max. 1 cerere/secundă (coadă globală),
// User-Agent propriu, rezultate în cache 24 h.
import type { FastifyInstance } from 'fastify';
import type { GeocodeResult } from '@stfbus/shared';
import { PIATRA_NEAMT_BBOX } from '@stfbus/shared';
import { config } from '../config';
import { network } from '../services/network';

const cache = new Map<string, { at: number; results: GeocodeResult[] }>();
const TTL = 24 * 3600e3;
let lastRequest = 0;
let chain: Promise<unknown> = Promise.resolve();

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/** Serializăm cererile către Nominatim, la cel puțin 1,1 s una de alta */
function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const wait = lastRequest + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequest = Date.now();
    return fn();
  });
  chain = run.catch(() => {});
  return run;
}

const KIND: Record<string, GeocodeResult['kind']> = { highway: 'street', place: 'place', amenity: 'poi', shop: 'poi', tourism: 'poi', leisure: 'poi', building: 'poi', railway: 'poi', historic: 'poi', office: 'poi' };

async function nominatim(q: string): Promise<GeocodeResult[]> {
  const key = norm(q);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.results;
  const [w, s, e, n] = PIATRA_NEAMT_BBOX;
  const url =
    `${config.nominatimUrl}/search?format=jsonv2&limit=8&addressdetails=1&accept-language=ro&countrycodes=ro` +
    `&viewbox=${w},${n},${e},${s}&bounded=1&q=${encodeURIComponent(q)}`;
  const rows = await throttled(async () => {
    const res = await fetch(url, { headers: { 'User-Agent': config.nominatimUserAgent, 'Accept-Language': 'ro' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    return (await res.json()) as {
      place_id: number; lat: string; lon: string; name: string; display_name: string; category: string; type: string;
      address?: Record<string, string>;
    }[];
  });
  const results: GeocodeResult[] = rows.map((r) => {
    const a = r.address ?? {};
    const street = a.road ? `${a.road}${a.house_number ? ` ${a.house_number}` : ''}` : '';
    const area = a.suburb || a.neighbourhood || a.quarter || '';
    return {
      id: `osm-${r.place_id}`,
      kind: KIND[r.category] ?? 'place',
      name: r.name || street || r.display_name.split(',')[0],
      detail: [r.name && street !== r.name ? street : '', area].filter(Boolean).join(', ') || 'Piatra Neamț',
      lat: Number(r.lat),
      lng: Number(r.lon),
    };
  });
  // fără duplicate (același nume, foarte aproape)
  const unique = results.filter((r, i) => results.findIndex((x) => x.name === r.name && Math.abs(x.lat - r.lat) + Math.abs(x.lng - r.lng) < 0.002) === i);
  cache.set(key, { at: Date.now(), results: unique });
  return unique;
}

export async function geocodeRoutes(app: FastifyInstance) {
  app.get('/api/geocode', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const q = String((req.query as { q?: string }).q ?? '').trim();
    if (q.length < 2) return [];
    const snap = await network.get();
    const nq = norm(q);
    const served = new Set(snap.active.flatMap((v) => v.stopPoints.map((s) => s.stopId)));
    // stațiile: o singură intrare pe nume (tur și retur au de obicei același nume)
    const seen = new Set<string>();
    const stops: GeocodeResult[] = [];
    for (const st of snap.stops.values()) {
      if (!st.active || !served.has(st.id) || !norm(st.name).includes(nq) || seen.has(norm(st.name))) continue;
      seen.add(norm(st.name));
      stops.push({ id: `stop-${st.id}`, kind: 'stop', name: st.name, detail: 'Stație', lat: st.lat, lng: st.lng, stopId: st.id });
    }
    stops.sort((a, b) => Number(!norm(a.name).startsWith(nq)) - Number(!norm(b.name).startsWith(nq)));
    let places: GeocodeResult[] = [];
    if (q.length >= 3) {
      try {
        places = await nominatim(q);
      } catch {
        /* fără Nominatim: doar stațiile */
      }
    }
    return [...stops.slice(0, 5), ...places].slice(0, 10);
  });
}
