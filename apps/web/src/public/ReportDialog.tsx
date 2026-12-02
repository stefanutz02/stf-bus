import type { StopArrivalsDto } from '@stfbus/shared';

/** Semnalarea „autobuzul nu a venit” – implementată în pasul dedicat */
export function ReportButton(_: { stopId: number; arrivals: StopArrivalsDto | null }) {
  return null;
}
