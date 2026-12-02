// Utilitare geometrice: distanțe, proiecții pe polilinie, tăiere de segmente.
import type { LngLat } from './types';

const R = 6371008.8;
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

export const PIATRA_NEAMT_CENTER = { lat: 46.927, lng: 26.371 };
/** [vest, sud, est, nord] – zona orașului, folosită pentru geocodare și trafic */
export const PIATRA_NEAMT_BBOX: [number, number, number, number] = [26.28, 46.88, 26.46, 46.98];

export function haversine(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export const distLL = (a: LngLat, b: LngLat) => haversine(a[1], a[0], b[1], b[0]);

export function bearingDeg(a: LngLat, b: LngLat): number {
  const φ1 = toRad(a[1]);
  const φ2 = toRad(b[1]);
  const Δλ = toRad(b[0] - a[0]);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function angleDiff(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

/** Distanțele cumulate pe fiecare vârf al poliliniei */
export function cumulativeDistances(line: LngLat[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1] + distLL(line[i - 1], line[i]));
  return out;
}

export interface Projection {
  /** distanța de la începutul poliliniei până la punctul proiectat (m) */
  along: number;
  /** distanța perpendiculară de la punct la polilinie (m) */
  offset: number;
  segIndex: number;
  point: LngLat;
  bearing: number;
}

/**
 * Proiectează un punct pe polilinie. Folosește o aproximare plană locală
 * (suficient de precisă la scara unui oraș).
 */
export function projectOnLine(
  line: LngLat[],
  p: LngLat,
  cum?: number[],
  fromIndex = 0,
  toIndex = line.length - 1,
): Projection {
  const c = cum ?? cumulativeDistances(line);
  const kx = Math.cos(toRad(p[1])) * 111320;
  const ky = 110540;
  let best: Projection = { along: 0, offset: Infinity, segIndex: 0, point: line[0], bearing: 0 };
  for (let i = Math.max(0, fromIndex); i < Math.min(toIndex, line.length - 1); i++) {
    const a = line[i];
    const b = line[i + 1];
    const ax = (a[0] - p[0]) * kx;
    const ay = (a[1] - p[1]) * ky;
    const bx = (b[0] - p[0]) * kx;
    const by = (b[1] - p[1]) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = ax + t * dx;
    const py = ay + t * dy;
    const d = Math.sqrt(px * px + py * py);
    if (d < best.offset) {
      const segLen = c[i + 1] - c[i];
      best = {
        along: c[i] + t * segLen,
        offset: d,
        segIndex: i,
        point: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])],
        bearing: bearingDeg(a, b),
      };
    }
  }
  return best;
}

/** Punctul (și direcția) aflat la `along` metri pe polilinie */
export function pointAlong(line: LngLat[], along: number, cum?: number[]): { point: LngLat; bearing: number; segIndex: number } {
  const c = cum ?? cumulativeDistances(line);
  if (line.length < 2) return { point: line[0], bearing: 0, segIndex: 0 };
  if (along <= 0) return { point: line[0], bearing: bearingDeg(line[0], line[1]), segIndex: 0 };
  const total = c[c.length - 1];
  if (along >= total) {
    const n = line.length;
    return { point: line[n - 1], bearing: bearingDeg(line[n - 2], line[n - 1]), segIndex: n - 2 };
  }
  // căutare binară pe distanțele cumulate
  let lo = 0;
  let hi = c.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (c[mid] <= along) lo = mid;
    else hi = mid;
  }
  const seg = c[hi] - c[lo];
  const t = seg > 0 ? (along - c[lo]) / seg : 0;
  const a = line[lo];
  const b = line[hi];
  return { point: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], bearing: bearingDeg(a, b), segIndex: lo };
}

/** Bucata de polilinie între două distanțe */
export function sliceLine(line: LngLat[], from: number, to: number, cum?: number[]): LngLat[] {
  const c = cum ?? cumulativeDistances(line);
  if (to <= from) return [pointAlong(line, from, c).point];
  const start = pointAlong(line, from, c);
  const end = pointAlong(line, to, c);
  const out: LngLat[] = [start.point];
  for (let i = start.segIndex + 1; i <= end.segIndex; i++) out.push(line[i]);
  out.push(end.point);
  return out;
}

/** Eșantionează puncte la fiecare `stepM` metri (pentru interogări de trafic) */
export function samplePoints(line: LngLat[], stepM: number): { point: LngLat; along: number }[] {
  const c = cumulativeDistances(line);
  const total = c[c.length - 1] ?? 0;
  const out: { point: LngLat; along: number }[] = [];
  for (let d = stepM / 2; d < total; d += stepM) out.push({ point: pointAlong(line, d, c).point, along: d });
  if (out.length === 0 && line.length) out.push({ point: line[0], along: 0 });
  return out;
}

/** Punct în poligon (ray casting); inelul exterior al unui GeoJSON Polygon */
export function pointInPolygon(p: LngLat, ring: LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentsIntersect(a: LngLat, b: LngLat, c: LngLat, d: LngLat): boolean {
  const o = (p: LngLat, q: LngLat, r: LngLat) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

/** Polilinia trece prin poligon? Întoarce și intervalul de distanțe afectat. */
export function lineIntersectsPolygon(line: LngLat[], ring: LngLat[]): { hit: boolean; fromM: number; toM: number } {
  const c = cumulativeDistances(line);
  let fromM = Infinity;
  let toM = -Infinity;
  for (let i = 0; i < line.length; i++) {
    let hit = pointInPolygon(line[i], ring);
    if (!hit && i < line.length - 1) {
      for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
        if (segmentsIntersect(line[i], line[i + 1], ring[j], ring[k])) {
          hit = true;
          break;
        }
      }
    }
    if (hit) {
      fromM = Math.min(fromM, c[i]);
      toM = Math.max(toM, c[Math.min(i + 1, c.length - 1)]);
    }
  }
  return { hit: fromM !== Infinity, fromM, toM };
}

/** Distanța minimă de la un punct la marginea poligonului (m, aproximativ) */
export function distanceToPolygon(p: LngLat, ring: LngLat[]): number {
  if (pointInPolygon(p, ring)) return 0;
  return projectOnLine(ring, p).offset;
}

export function bboxOf(points: LngLat[]): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of points) {
    w = Math.min(w, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y);
  }
  return [w, s, e, n];
}
