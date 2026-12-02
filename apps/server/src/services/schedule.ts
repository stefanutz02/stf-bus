// Orarul în milisecunde absolute + timpul planificat de parcurs pe o variantă.
import type { Direction } from '@stfbus/shared';
import { bucharestMidnight, dayTypeOf, hhmmToMinutes } from '@stfbus/shared';
import { getDepartures } from '../routes/timetables';
import { config } from '../config';
import type { RuntimeVariant } from './network';

const DAY = 86400e3;

/** Plecările (ms) pentru ieri, azi și mâine, sortate – acoperă și cursele de după miezul nopții */
export async function departuresAround(lineId: number, dir: Direction, atMs: number): Promise<number[]> {
  const out: number[] = [];
  for (const offset of [-1, 0, 1]) {
    // ora 12:00 a zilei respective evită problemele de schimbare a orei de vară
    const noon = new Date(bucharestMidnight(new Date(atMs)).getTime() + offset * DAY + 12 * 3600e3);
    const midnight = bucharestMidnight(noon).getTime();
    for (const hhmm of await getDepartures(lineId, dir, dayTypeOf(noon))) out.push(midnight + hhmmToMinutes(hhmm) * 60e3);
  }
  return out.sort((a, b) => a - b);
}

export const refSpeedMps = () => config.refSpeedKmh / 3.6;

/**
 * Timpul planificat (secunde) de la capăt până la distanța `along`, după orar:
 * viteza de referință + staționarea în stațiile intermediare.
 */
export function plannedOffsetS(v: RuntimeVariant, along: number): number {
  let stopsBefore = 0;
  for (const s of v.stopPoints) if (s.distanceM > 5 && s.distanceM < along - 1) stopsBefore++;
  return along / refSpeedMps() + stopsBefore * config.dwellSeconds;
}

/** Durata planificată a întregii curse */
export const plannedTripS = (v: RuntimeVariant) => plannedOffsetS(v, v.lengthM + 1);
