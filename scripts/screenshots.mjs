// Capturile de ecran din README (docs/screenshots/*.webp).
//
// Cerințe: `npm run dev` pornit și date în bază (de ex. `npm run seed:demo`).
// Scriptul creează temporar un ecran de kiosk și o închidere de test, apoi le șterge.
//   npm run screenshots
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs/screenshots');
mkdirSync(out, { recursive: true });
const WEB = process.env.STFBUS_WEB ?? 'http://localhost:5173';
const API = process.env.STFBUS_API ?? 'http://localhost:4000';
const EMAIL = process.env.ADMIN_EMAIL ?? 'admin@stfbus.local';
const PASSWORD = process.env.ADMIN_PASSWORD ?? 'stfbus-admin';

const j = (r) => r.json();
const { token } = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) }).then(j);
if (!token) throw new Error('Autentificare eșuată – verifică ADMIN_EMAIL / ADMIN_PASSWORD.');
const auth = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
const net = await fetch(`${API}/api/network`).then(j);
if (!net.variants.length) throw new Error('Nu există trasee active. Rulează întâi `npm run seed:demo`.');

// stația de prezentare: o stație intermediară a primei variante
const v0 = net.variants.find((v) => v.direction === 'OUTBOUND') ?? net.variants[0];
const stopId = v0.stops[Math.floor(v0.stops.length / 2)].stopId;
const lineId = v0.lineId;
const farStop = net.stops.find((s) => s.id === v0.stops[v0.stops.length - 1].stopId);
const kiosk = await fetch(`${API}/api/kiosks`, { method: 'POST', headers: auth, body: JSON.stringify({ stopId, name: 'Captură README' }) }).then(j);

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function shot(file, url, { width = 1440, height = 900, scale = 1, wait = 4500, action } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, locale: 'ro-RO', timezoneId: 'Europe/Bucharest' });
  const page = await ctx.newPage();
  await page.goto(`${WEB}/favicon.svg`);
  await page.evaluate(([t, k]) => {
    localStorage.setItem('stfbus.admin.token', t);
    localStorage.setItem('stfbus.kiosk.token', k);
  }, [token, kiosk.token]);
  await page.goto(WEB + url, { waitUntil: 'load' });
  await page.waitForTimeout(wait);
  if (action) await action(page);
  const buf = await page.screenshot();
  await sharp(buf).webp({ quality: 82 }).toFile(path.join(out, file));
  await ctx.close();
  console.log('✓', file);
  return buf;
}

const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844, scale: 2 };
const kioskVp = { width: 540, height: 960, scale: 2 };

await shot('admin-dispecerat.webp', '/admin', { ...desktop, wait: 6000 });
await shot('admin-linii.webp', '/admin/linii', desktop);
await shot('admin-statii.webp', '/admin/statii', {
  ...desktop,
  action: async (p) => {
    await p.locator('aside li button').nth(2).click();
    await p.waitForTimeout(1500);
  },
});
await shot('admin-trasee.webp', '/admin/trasee', desktop);
await shot('admin-orare.webp', '/admin/orare', desktop);
await shot('admin-simulator.webp', '/admin/simulator', { ...desktop, wait: 6000 });

// închidere de test pentru captura de deviere (ciornă, nu se aplică)
const mid = net.stops.find((s) => s.id === stopId);
const d = 0.0012;
const closure = await fetch(`${API}/api/closures`, {
  method: 'POST',
  headers: auth,
  body: JSON.stringify({
    name: 'Centrul închis',
    reason: 'Festivalul Cetății',
    kind: 'POLYGON',
    ring: [[mid.lng - d * 1.4, mid.lat - d], [mid.lng + d * 1.4, mid.lat - d], [mid.lng + d * 1.4, mid.lat + d], [mid.lng - d * 1.4, mid.lat + d]],
    validFrom: new Date().toISOString(),
    validTo: new Date(Date.now() + 4 * 3600e3).toISOString(),
  }),
}).then(j);
await shot('admin-devieri.webp', '/admin/devieri', {
  ...desktop,
  action: async (p) => {
    await p.getByText('Centrul închis').first().click();
    await p.waitForTimeout(6000);
  },
});
await fetch(`${API}/api/closures/${closure.id}`, { method: 'DELETE', headers: auth });

const kioskNight = await shot('kiosk-noapte.webp', '/kiosk?tema=noapte', kioskVp);
const kioskDay = await shot('kiosk-zi.webp', '/kiosk?tema=zi', kioskVp);
await shot('kiosk-planificator.webp', '/kiosk?tema=noapte', {
  ...kioskVp,
  wait: 2500,
  action: async (p) => {
    await p.getByText('Unde vrei să ajungi?').click();
    const word = farStop.name.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z ]/g, '').slice(0, 4);
    for (const ch of word) await p.locator('button', { hasText: new RegExp(`^${ch}$`) }).first().click();
    await p.waitForTimeout(3000);
    await p.getByText(farStop.name).first().click();
    await p.waitForTimeout(6000);
  },
});
await shot('kiosk-raport.webp', '/kiosk?tema=zi', {
  ...kioskVp,
  wait: 2500,
  action: async (p) => {
    await p.getByText('Autobuzul nu a venit').click();
    await p.waitForTimeout(2000);
  },
});

const pubMap = await shot('public-harta.webp', '/', { ...phone, wait: 6000 });
await shot('public-statie.webp', `/statie/${stopId}`, phone);
await shot('public-linie.webp', `/linie/${lineId}`, phone);
await shot('public-planificator.webp', `/planifica?fromStop=${v0.stops[0].stopId}&toLat=${farStop.lat}&toLng=${farStop.lng}&toName=${encodeURIComponent(farStop.name)}`, { ...phone, wait: 6000 });

// coperta: ecranul din stație (noapte), aplicația și ecranul din stație (zi), pe fundalul Bistrița
const cover = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const b64 = (buf) => `data:image/png;base64,${buf.toString('base64')}`;
await cover.setContent(`
  <html><body style="margin:0;width:1600px;height:900px;background:#0F2230;display:flex;align-items:center;justify-content:center;gap:56px;font-family:sans-serif">
    <img src="${b64(kioskNight)}" style="height:780px;border-radius:22px;box-shadow:0 30px 80px -20px #000a">
    <img src="${b64(pubMap)}" style="height:700px;border-radius:34px;border:10px solid #14202B;box-shadow:0 30px 80px -20px #000a">
    <img src="${b64(kioskDay)}" style="height:780px;border-radius:22px;box-shadow:0 30px 80px -20px #000a">
  </body></html>`);
await cover.waitForTimeout(500);
await sharp(await cover.screenshot()).webp({ quality: 84 }).toFile(path.join(out, 'cover.webp'));
console.log('✓ cover.webp');

await browser.close();
// curățenie: ecranul de kiosk folosit pentru capturi
const kiosks = await fetch(`${API}/api/kiosks`, { headers: auth }).then(j);
for (const k of kiosks.filter((k) => k.name === 'Captură README')) {
  await fetch(`${API}/api/kiosks/${k.id}/revoke`, { method: 'POST', headers: auth, body: '{}' });
  await fetch(`${API}/api/kiosks/${k.id}`, { method: 'DELETE', headers: auth });
}
console.log(`Capturi salvate în ${path.relative(root, out)}`);
