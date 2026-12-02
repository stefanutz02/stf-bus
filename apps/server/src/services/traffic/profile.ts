// Profil orar de rezervă, folosit DOAR când nu există trafic live (fără cheie TomTom sau API căzut).
// Nu e trafic inventat: e o estimare generică pe ore de vârf, afișată clar în UI ca
// „estimare fără trafic live”.
import { bucharestParts, dayTypeOf } from '@stfbus/shared';

/** factor de viteză (1 = flux liber) pe ore, zile lucrătoare */
const WEEKDAY = [1, 1, 1, 1, 1, 0.97, 0.9, 0.72, 0.75, 0.86, 0.9, 0.88, 0.84, 0.82, 0.85, 0.8, 0.72, 0.7, 0.8, 0.88, 0.93, 0.97, 1, 1];
const SATURDAY = [1, 1, 1, 1, 1, 1, 0.97, 0.94, 0.9, 0.86, 0.82, 0.8, 0.8, 0.84, 0.88, 0.9, 0.88, 0.88, 0.9, 0.93, 0.96, 1, 1, 1];
const SUNDAY = [1, 1, 1, 1, 1, 1, 1, 0.98, 0.96, 0.93, 0.9, 0.88, 0.88, 0.9, 0.93, 0.94, 0.93, 0.92, 0.93, 0.96, 0.98, 1, 1, 1];

export function fallbackFactor(at: Date): number {
  const p = bucharestParts(at);
  const table = { WEEKDAY, SATURDAY, SUNDAY }[dayTypeOf(at)];
  // interpolare liniară între ore, ca factorul să nu sară brusc
  const a = table[p.hh];
  const b = table[(p.hh + 1) % 24];
  return a + (b - a) * (p.mm / 60);
}
