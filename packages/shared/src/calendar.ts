// Tipul zilei (lucrătoare / sâmbătă / duminică-sărbători) cu sărbătorile legale din România.
import type { DayType } from './types';

/** Paștele ortodox (algoritmul Meeus pentru calendarul iulian + 13 zile) */
export function orthodoxEaster(year: number): Date {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  const julian = new Date(Date.UTC(year, month - 1, day));
  julian.setUTCDate(julian.getUTCDate() + 13);
  return julian;
}

const ymd = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

const cache = new Map<number, Set<string>>();

/** Sărbătorile legale (zile libere) din România pentru un an, în format AAAA-LL-ZZ */
export function romanianHolidays(year: number): Set<string> {
  const hit = cache.get(year);
  if (hit) return hit;
  const fixed = ['01-01', '01-02', '01-06', '01-07', '01-24', '05-01', '06-01', '08-15', '11-30', '12-01', '12-25', '12-26'];
  const set = new Set(fixed.map((md) => `${year}-${md}`));
  const easter = orthodoxEaster(year);
  for (const offset of [-2, 0, 1, 49, 50]) {
    const d = new Date(easter);
    d.setUTCDate(d.getUTCDate() + offset);
    set.add(ymd(d));
  }
  cache.set(year, set);
  return set;
}

/** Componentele datei în fusul orar Europe/Bucharest */
export function bucharestParts(date: Date): { y: number; m: number; d: number; hh: number; mm: number; ss: number; weekday: number } {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    weekday: 'short', hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return {
    y: Number(parts.year), m: Number(parts.month), d: Number(parts.day),
    hh: Number(parts.hour) % 24, mm: Number(parts.minute), ss: Number(parts.second), weekday: wd,
  };
}

export function dayTypeOf(date: Date): DayType {
  const p = bucharestParts(date);
  const key = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  if (p.weekday === 0 || romanianHolidays(p.y).has(key)) return 'SUNDAY';
  if (p.weekday === 6) return 'SATURDAY';
  return 'WEEKDAY';
}

/** Offset-ul (ms) dintre UTC și ora României la un moment dat */
function bucharestOffsetMs(date: Date): number {
  const p = bucharestParts(date);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Miezul nopții (ora României) pentru ziua care conține `date` */
export function bucharestMidnight(date: Date): Date {
  const p = bucharestParts(date);
  const guess = new Date(Date.UTC(p.y, p.m - 1, p.d, 0, 0, 0));
  return new Date(guess.getTime() - bucharestOffsetMs(guess));
}

/** „HH:MM” → minute de la miezul nopții */
export function hhmmToMinutes(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToHhmm(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Generează plecări „la fiecare X minute între HH:MM și HH:MM” */
export function generateDepartures(from: string, to: string, everyMin: number): string[] {
  const start = hhmmToMinutes(from);
  let end = hhmmToMinutes(to);
  if (end < start) end += 1440;
  const out: string[] = [];
  for (let t = start; t <= end && out.length < 500; t += Math.max(1, everyMin)) out.push(minutesToHhmm(t));
  return out;
}

export const DAY_TYPE_LABEL: Record<DayType, string> = {
  WEEKDAY: 'Zile lucrătoare',
  SATURDAY: 'Sâmbătă',
  SUNDAY: 'Duminică și sărbători',
};

export const DIRECTION_LABEL = { OUTBOUND: 'Tur', INBOUND: 'Retur' } as const;
