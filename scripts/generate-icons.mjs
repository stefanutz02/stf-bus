// Generează iconițele PWA din logo-ul STFBus (randare cu Playwright/Chromium).
// node scripts/generate-icons.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'apps/web/public/icons');
mkdirSync(out, { recursive: true });

const mark = (pad) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="100%" height="100%">
  <rect width="48" height="48" rx="${pad ? 0 : 11}" fill="#14202B"/>
  <g transform="${pad ? 'translate(9.6 9.6) scale(0.6)' : ''}">
    <path d="M34 13H20.5a7 7 0 0 0 0 14h7a7 7 0 0 1 0 14H14" fill="none" stroke="#FFC930" stroke-width="5" stroke-linecap="round"/>
    <circle cx="34" cy="13" r="4.2" fill="#fff" stroke="#14202B" stroke-width="2"/>
    <circle cx="14" cy="41" r="4.2" fill="#fff" stroke="#14202B" stroke-width="2"/>
  </g>
</svg>`;

const jobs = [
  { file: 'icon-192.png', size: 192, pad: false },
  { file: 'icon-512.png', size: 512, pad: false },
  { file: 'maskable-512.png', size: 512, pad: true },
  { file: 'apple-touch-icon.png', size: 180, pad: true },
];

const browser = await chromium.launch();
for (const j of jobs) {
  const page = await browser.newPage({ viewport: { width: j.size, height: j.size } });
  await page.setContent(`<html><body style="margin:0;background:transparent">${mark(j.pad)}</body></html>`);
  await page.screenshot({ path: path.join(out, j.file), omitBackground: true });
  await page.close();
}
await browser.close();
console.log('Iconițe generate în apps/web/public/icons');
