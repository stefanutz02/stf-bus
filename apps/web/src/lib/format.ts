const TZ = 'Europe/Bucharest';

export function fmtTime(d: Date | string | number): string {
  return new Date(d).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
}

export function fmtDateTime(d: Date | string | number): string {
  return new Date(d).toLocaleString('ro-RO', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: TZ,
  });
}

export function fmtDate(d: Date | string | number): string {
  return new Date(d).toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
}

/** „acum”, „1 min”, „12 min” – folosit în listele de sosiri */
export function fmtEta(seconds: number): { value: string; unit: string } {
  if (seconds < 45) return { value: 'acum', unit: '' };
  const m = Math.round(seconds / 60);
  return { value: String(m), unit: 'min' };
}

export function fmtDelay(s: number | null | undefined): string | null {
  if (s == null) return null;
  const m = Math.round(s / 60);
  if (m >= 1) return `+${m} min`;
  if (m <= -1) return `${m} min`;
  return 'la timp';
}

export function fmtDistance(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

export function fmtDuration(s: number): string {
  const m = Math.max(1, Math.round(s / 60));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function timeAgo(d: string | null | undefined, now = Date.now()): string {
  if (!d) return 'niciodată';
  const s = Math.max(0, (now - Date.parse(d)) / 1000);
  if (s < 60) return 'acum câteva secunde';
  if (s < 3600) return `acum ${Math.round(s / 60)} min`;
  if (s < 86400) return `acum ${Math.round(s / 3600)} h`;
  return `acum ${Math.round(s / 86400)} zile`;
}

export const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
