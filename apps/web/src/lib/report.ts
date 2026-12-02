import type { ArrivalDto, Direction, StopArrivalsDto } from '@stfbus/shared';
import { api } from './api';

export interface ReportChoice {
  key: string;
  lineId: number;
  lineCode: string;
  color: string;
  direction: Direction;
  headsign: string;
  expectedAt: string | null;
}

const COOLDOWN_KEY = 'stfbus.reports';
const COOLDOWN_MS = 10 * 60e3;

/** Liniile care pot fi raportate într-o stație (una pe linie + sens) */
export function reportChoices(data: StopArrivalsDto | null, now: number): ReportChoice[] {
  const map = new Map<string, ReportChoice>();
  for (const a of data?.arrivals ?? []) {
    const k = `${a.lineId}:${a.direction}`;
    if (map.has(k)) continue;
    map.set(k, { key: k, lineId: a.lineId, lineCode: a.lineCode, color: a.color, direction: a.direction, headsign: a.headsign, expectedAt: expected(a, now) });
  }
  return [...map.values()].sort((a, b) => a.lineCode.localeCompare(b.lineCode, 'ro', { numeric: true }));
}

/** Ora așteptată: cursa din orar de acum ±10 minute, altfel „acum” */
function expected(a: ArrivalDto, now: number): string | null {
  if (a.scheduledAt && Math.abs(Date.parse(a.scheduledAt) - now) < 10 * 60e3) return a.scheduledAt;
  return new Date(now).toISOString();
}

function cooldowns(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(COOLDOWN_KEY) ?? '{}');
  } catch {
    return {};
  }
}

/** Minutele rămase până când linia poate fi raportată din nou de pe acest dispozitiv */
export function cooldownLeft(stopId: number, lineId: number): number {
  const t = cooldowns()[`${stopId}:${lineId}`];
  return t ? Math.max(0, Math.ceil((t + COOLDOWN_MS - Date.now()) / 60e3)) : 0;
}

export async function sendReport(stopId: number, c: ReportChoice, auth: 'kiosk' | 'none') {
  await api.post('/api/reports', { lineId: c.lineId, stopId, direction: c.direction, expectedAt: c.expectedAt }, auth);
  const all = cooldowns();
  all[`${stopId}:${c.lineId}`] = Date.now();
  localStorage.setItem(COOLDOWN_KEY, JSON.stringify(all));
}
