// Contrast WCAG pentru culorile liniilor (verificare în admin).

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Textul (alb sau aproape-negru) care se citește cel mai bine pe culoarea dată */
export function readableTextOn(bg: string): '#FFFFFF' | '#0B1620' {
  return contrastRatio(bg, '#FFFFFF') >= contrastRatio(bg, '#0B1620') ? '#FFFFFF' : '#0B1620';
}

/** Diferența perceptuală aproximativă între două culori (0–~765) */
export function colorDistance(a: string, b: string): number {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  if (!x || !y) return 0;
  const rmean = (x[0] + y[0]) / 2;
  const dr = x[0] - y[0], dg = x[1] - y[1], db = x[2] - y[2];
  return Math.sqrt((2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db);
}

export interface ColorCheck {
  ok: boolean;
  warnings: string[];
  textColor: string;
  contrastWithText: number;
  contrastOnMapLight: number;
  contrastOnMapDark: number;
}

/** Verifică o culoare de linie: chip lizibil + vizibilă pe harta de zi și de noapte */
export function checkLineColor(hex: string): ColorCheck {
  const textColor = readableTextOn(hex);
  const contrastWithText = contrastRatio(hex, textColor);
  const contrastOnMapLight = contrastRatio(hex, '#F2EFE9');
  const contrastOnMapDark = contrastRatio(hex, '#0F1A22');
  const warnings: string[] = [];
  if (contrastWithText < 4.5) warnings.push(`Textul pe chip are contrast ${contrastWithText.toFixed(1)}:1 (minim 4.5:1).`);
  if (contrastOnMapLight < 2) warnings.push('Culoarea se vede slab pe harta de zi.');
  if (contrastOnMapDark < 2) warnings.push('Culoarea se vede slab pe harta de noapte.');
  return { ok: warnings.length === 0, warnings, textColor, contrastWithText, contrastOnMapLight, contrastOnMapDark };
}

/** Paletă propusă pentru linii – saturate, distincte, lizibile cu text alb sau negru */
export const LINE_PALETTE = [
  '#E4002B', '#0057B8', '#00965E', '#F2A900', '#7B2CBF', '#E35205',
  '#00A3AD', '#C6007E', '#2E4A9E', '#6A8D00', '#B5121B', '#00778B',
];
