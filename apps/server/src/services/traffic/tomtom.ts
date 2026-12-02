// Trafic real prin TomTom Traffic API (Flow Segment Data + Incident Details).
//
// Respectăm cota gratuită:
//  - eșantionăm puncte pe trasee (~la 450 m), deduplicate pe o grilă (~150 m) între linii;
//  - fiecare punct are cache de minim 3 minute;
//  - intervalul de reîmprospătare se calculează din bugetul zilnic (TOMTOM_DAILY_BUDGET),
//    deci cu multe puncte se interoghează mai rar, niciodată „per autobuz per secundă”.
import type { LngLat, TrafficStatusDto } from '@stfbus/shared';
import { PIATRA_NEAMT_BBOX, samplePoints } from '@stfbus/shared';
import { config } from '../../config';
import { bus } from '../../events';
import { network } from '../network';
import type { TrafficProvider } from './index';

interface SamplePoint {
  key: string;
  point: LngLat;
  factor: number | null;
  currentKmh: number | null;
  freeFlowKmh: number | null;
  closed: boolean;
  fetchedAt: number;
  failures: number;
}

interface VariantSegment {
  from: number;
  to: number;
  key: string;
}

const STEP_M = 450;
const GRID = 0.0015;
const MIN_CACHE_MS = 3 * 60e3;
const STALE_MS = 25 * 60e3;
const INCIDENT_EVERY_MS = 10 * 60e3;
const INCIDENT_RESERVE = 150;

export interface TrafficIncident {
  id: string;
  type: string;
  description: string;
  from: string | null;
  to: string | null;
  delayS: number | null;
  point: LngLat;
}

export class TomTomProvider implements TrafficProvider {
  readonly name = 'TomTom Traffic';
  private points = new Map<string, SamplePoint>();
  private segments = new Map<number, VariantSegment[]>();
  private timer: NodeJS.Timeout | null = null;
  private requestsToday = 0;
  private day = new Date().toDateString();
  private lastUpdateAt: number | null = null;
  private lastError: string | null = null;
  private backoffUntil = 0;
  private incidents: TrafficIncident[] = [];
  private incidentsAt = 0;
  private rebuildPending = true;

  start() {
    bus.on('network:changed', () => (this.rebuildPending = true));
    this.timer = setInterval(() => void this.tick(), 4000);
    this.timer.unref();
    void this.tick();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  /** interval de reîmprospătare per punct, ca să încăpem în bugetul zilnic */
  private refreshMs() {
    const budget = Math.max(100, config.tomtomDailyBudget - INCIDENT_RESERVE);
    return Math.max(MIN_CACHE_MS, Math.ceil((this.points.size * 86400e3) / budget));
  }

  private async rebuild() {
    this.rebuildPending = false;
    const snap = await network.get();
    const seen = new Set<string>();
    this.segments.clear();
    for (const v of snap.active) {
      const segs: VariantSegment[] = [];
      for (const s of samplePoints(v.geometry, STEP_M)) {
        const key = `${Math.round(s.point[1] / GRID)}:${Math.round(s.point[0] / GRID)}`;
        seen.add(key);
        if (!this.points.has(key)) {
          this.points.set(key, { key, point: s.point, factor: null, currentKmh: null, freeFlowKmh: null, closed: false, fetchedAt: 0, failures: 0 });
        }
        segs.push({ from: s.along - STEP_M / 2, to: s.along + STEP_M / 2, key });
      }
      this.segments.set(v.id, segs);
    }
    for (const k of [...this.points.keys()]) if (!seen.has(k)) this.points.delete(k);
  }

  private budgetLeft() {
    const today = new Date().toDateString();
    if (today !== this.day) {
      this.day = today;
      this.requestsToday = 0;
    }
    return config.tomtomDailyBudget - this.requestsToday;
  }

  private async tick() {
    try {
      if (this.rebuildPending) await this.rebuild();
      if (Date.now() < this.backoffUntil) return;
      if (Date.now() - this.incidentsAt > INCIDENT_EVERY_MS && this.budgetLeft() > 0) await this.fetchIncidents();
      // câte puncte „expirate” procesăm pe tick, ca să nu facem rafale
      const due = [...this.points.values()]
        .filter((p) => Date.now() - p.fetchedAt > this.refreshMs())
        .sort((a, b) => a.fetchedAt - b.fetchedAt)
        .slice(0, 3);
      for (const p of due) {
        if (this.budgetLeft() <= INCIDENT_RESERVE) break;
        await this.fetchFlow(p);
      }
    } catch (e) {
      this.lastError = (e as Error).message;
    }
  }

  private async fetchFlow(p: SamplePoint) {
    this.requestsToday++;
    const url =
      `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/12/json` +
      `?point=${p.point[1].toFixed(5)},${p.point[0].toFixed(5)}&unit=KMPH&openLr=false&key=${encodeURIComponent(config.tomtomKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (res.status === 403 || res.status === 401) {
      this.lastError = 'Cheie TomTom invalidă sau fără acces la Traffic API.';
      this.backoffUntil = Date.now() + 15 * 60e3;
      return;
    }
    if (res.status === 429) {
      this.lastError = 'Limita TomTom atinsă (429). Reîncerc mai târziu.';
      this.backoffUntil = Date.now() + 10 * 60e3;
      return;
    }
    if (!res.ok) {
      p.failures++;
      p.fetchedAt = Date.now();
      this.lastError = `TomTom HTTP ${res.status}`;
      return;
    }
    const j = (await res.json()) as { flowSegmentData?: { currentSpeed: number; freeFlowSpeed: number; roadClosure?: boolean } };
    const f = j.flowSegmentData;
    p.fetchedAt = Date.now();
    if (!f || !f.freeFlowSpeed) return;
    p.currentKmh = f.currentSpeed;
    p.freeFlowKmh = f.freeFlowSpeed;
    p.closed = !!f.roadClosure;
    p.factor = p.closed ? 0.15 : Math.max(0.15, Math.min(1.05, f.currentSpeed / f.freeFlowSpeed));
    p.failures = 0;
    this.lastUpdateAt = Date.now();
    this.lastError = null;
    bus.emit('traffic:updated');
  }

  private async fetchIncidents() {
    this.incidentsAt = Date.now();
    this.requestsToday++;
    const [w, s, e, n] = PIATRA_NEAMT_BBOX;
    const fields = encodeURIComponent('{incidents{type,geometry{type,coordinates},properties{id,iconCategory,events{description},from,to,delay}}}');
    const url =
      `https://api.tomtom.com/traffic/services/5/incidentDetails?bbox=${w},${s},${e},${n}` +
      `&fields=${fields}&language=ro-RO&timeValidityFilter=present&key=${encodeURIComponent(config.tomtomKey)}`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) return;
      const j = (await res.json()) as {
        incidents?: { geometry: { type: string; coordinates: unknown }; properties: { id: string; iconCategory: number; events?: { description: string }[]; from?: string; to?: string; delay?: number } }[];
      };
      this.incidents = (j.incidents ?? []).map((i) => {
        const c = i.geometry.coordinates as number[] | number[][];
        const point = (Array.isArray(c[0]) ? (c as number[][])[0] : (c as number[])) as LngLat;
        return {
          id: i.properties.id,
          type: INCIDENT_TYPES[i.properties.iconCategory] ?? 'Incident',
          description: i.properties.events?.map((e) => e.description).join(', ') ?? '',
          from: i.properties.from ?? null,
          to: i.properties.to ?? null,
          delayS: i.properties.delay ?? null,
          point,
        };
      });
    } catch {
      /* incidentele sunt opționale */
    }
  }

  factorAt(variantId: number, along: number): number | null {
    const segs = this.segments.get(variantId);
    if (!segs?.length) return null;
    // căutare binară pe segmente (sunt sortate după distanță)
    let lo = 0, hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (segs[mid].to < along) lo = mid + 1;
      else hi = mid;
    }
    const p = this.points.get(segs[lo].key);
    if (!p || p.factor == null || Date.now() - p.fetchedAt > STALE_MS) return null;
    return p.factor;
  }

  samples() {
    return [...this.points.values()].map((p) => ({ lat: p.point[1], lng: p.point[0], factor: p.factor, currentKmh: p.currentKmh, freeFlowKmh: p.freeFlowKmh, closed: p.closed, ageS: p.fetchedAt ? Math.round((Date.now() - p.fetchedAt) / 1000) : null }));
  }

  incidentList() {
    return this.incidents;
  }

  status(): TrafficStatusDto {
    const fresh = this.lastUpdateAt != null && Date.now() - this.lastUpdateAt < STALE_MS;
    const known = [...this.points.values()].filter((p) => p.factor != null).length;
    return {
      provider: this.name,
      live: fresh && known > 0,
      configured: true,
      lastUpdateAt: this.lastUpdateAt ? new Date(this.lastUpdateAt).toISOString() : null,
      lastError: this.lastError,
      sampledPoints: this.points.size,
      requestsToday: this.requestsToday,
      dailyBudget: config.tomtomDailyBudget,
      refreshIntervalS: Math.round(this.refreshMs() / 1000),
      incidents: this.incidents.length,
      message: fresh
        ? `Trafic live TomTom: ${known}/${this.points.size} puncte pe trasee, actualizate la ~${Math.round(this.refreshMs() / 60e3)} min.`
        : this.lastError
          ? `TomTom indisponibil (${this.lastError}). Estimare fără trafic live.`
          : 'Se încarcă traficul live…',
    };
  }
}

const INCIDENT_TYPES: Record<number, string> = {
  1: 'Accident', 2: 'Ceață', 3: 'Condiții periculoase', 4: 'Ploaie', 5: 'Polei', 6: 'Ambuteiaj',
  7: 'Bandă închisă', 8: 'Drum închis', 9: 'Lucrări', 10: 'Vânt', 11: 'Inundație', 14: 'Vehicul defect',
};
