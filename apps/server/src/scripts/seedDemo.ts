// npm run seed:demo        – adaugă O SINGURĂ linie de test, marcată clar „DEMO”
// npm run unseed:demo      – o șterge complet (linie, stații DEMO, autobuze DEMO)
//
// Scopul: să vezi simulatorul mergând înainte să introduci datele reale.
// Stațiile sunt puse pe străzi reale din Piatra Neamț, dar linia NU este una reală.
import '../config';
import type { LngLat } from '@stfbus/shared';
import { generateDepartures } from '@stfbus/shared';
import { prisma } from '../db';
import { newToken } from '../auth';
import { computeVariantGeometry } from '../services/variantGeometry';
import { stopDistancesAlong } from '../services/routing';

const LINE_CODE = 'DEMO';
const MARK = 'DEMO – date de test, se pot șterge cu npm run unseed:demo';

// Puncte pe Bd. Decebal → Bd. 9 Mai → Bd. Traian (tur: de la Precista spre Gara Veche)
const STOPS: { name: string; lat: number; lng: number }[] = [
  { name: 'Precista', lat: 46.93342, lng: 26.36038 },
  { name: 'Petrodava', lat: 46.93023, lng: 26.36408 },
  { name: 'Bd. Decebal', lat: 46.92855, lng: 26.36775 },
  { name: 'Centru – Bd. Traian', lat: 46.92647, lng: 26.37277 },
  { name: 'Bd. Traian', lat: 46.92343, lng: 26.38014 },
  { name: 'Văleni', lat: 46.9206, lng: 26.3871 },
  { name: 'Gara Veche', lat: 46.91804, lng: 26.39437 },
];

async function remove() {
  const line = await prisma.line.findUnique({ where: { code: LINE_CODE } });
  if (line) await prisma.line.delete({ where: { id: line.id } });
  const s = await prisma.stop.deleteMany({ where: { code: { startsWith: 'DEMO-' } } });
  const v = await prisma.vehicle.deleteMany({ where: { fleetNumber: { startsWith: 'DEMO-' } } });
  console.log(`Șters: linia ${LINE_CODE}${line ? '' : ' (nu exista)'}, ${s.count} stații, ${v.count} autobuze.`);
}

async function seed() {
  if (await prisma.line.findUnique({ where: { code: LINE_CODE } })) {
    console.log('Linia DEMO există deja. Rulează întâi `npm run unseed:demo` dacă vrei s-o recreezi.');
    return;
  }
  const line = await prisma.line.create({
    data: { code: LINE_CODE, name: 'DEMO – Precista ↔ Gara Veche', colorOutbound: '#C6007E', colorInbound: '#00A3AD', active: true },
  });

  // Tur
  const tur = [];
  for (const [i, s] of STOPS.entries()) {
    tur.push(
      await prisma.stop.create({
        data: { name: s.name, code: `DEMO-${String(i + 1).padStart(2, '0')}T`, lat: s.lat, lng: s.lng, streetSide: 'right', hasShelter: i % 2 === 0, hasSmartScreen: i === 3, notes: MARK },
      }),
    );
  }
  const vOut = await prisma.routeVariant.create({
    data: { lineId: line.id, direction: 'OUTBOUND', kind: 'NORMAL', status: 'ACTIVE', stops: { create: tur.map((s, seq) => ({ stopId: s.id, seq })) } },
  });
  console.log('Calculez traseul tur pe străzi…');
  const r1 = await computeVariantGeometry(vOut.id);
  console.log(`  tur: ${(r1.distanceM / 1000).toFixed(2)} km prin ${r1.provider}`);

  // Retur: stațiile de pe partea cealaltă a străzii, la ~8 m, cu direcția inversă
  const geom = r1.geometry;
  const info = stopDistancesAlong(geom, tur.map((s) => [s.lng, s.lat] as LngLat));
  const retur = [];
  for (let i = tur.length - 1; i >= 0; i--) {
    const s = tur[i];
    const left = ((info[i].bearing - 90) * Math.PI) / 180;
    const d = 8;
    const lat = s.lat + (d * Math.cos(left)) / 111320;
    const lng = s.lng + (d * Math.sin(left)) / (111320 * Math.cos((s.lat * Math.PI) / 180));
    retur.push(
      await prisma.stop.create({
        data: {
          name: s.name,
          code: `DEMO-${String(i + 1).padStart(2, '0')}R`,
          lat,
          lng,
          bearing: Math.round((info[i].bearing + 180) % 360),
          streetSide: 'right',
          hasShelter: s.hasShelter,
          hasSmartScreen: s.hasSmartScreen,
          notes: MARK,
        },
      }),
    );
  }
  const vIn = await prisma.routeVariant.create({
    data: { lineId: line.id, direction: 'INBOUND', kind: 'NORMAL', status: 'ACTIVE', stops: { create: retur.map((s, seq) => ({ stopId: s.id, seq })) } },
  });
  console.log('Calculez traseul retur pe străzi…');
  const r2 = await computeVariantGeometry(vIn.id);
  console.log(`  retur: ${(r2.distanceM / 1000).toFixed(2)} km prin ${r2.provider}`);

  // Orar: la 12 minute în zilele lucrătoare, 20 sâmbătă, 30 duminica
  const plan = { WEEKDAY: 12, SATURDAY: 20, SUNDAY: 30 } as const;
  for (const direction of ['OUTBOUND', 'INBOUND']) {
    for (const [dayType, every] of Object.entries(plan)) {
      const start = direction === 'OUTBOUND' ? '05:00' : '05:15';
      await prisma.timetable.create({
        data: { lineId: line.id, direction, dayType, departures: JSON.stringify(generateDepartures(start, '23:30', every)) },
      });
    }
  }

  // Trei autobuze pe linie
  for (const n of [1, 2, 3]) {
    await prisma.vehicle.create({
      data: { fleetNumber: `DEMO-${n}`, plate: `NT-DEMO-0${n}`, lineId: line.id, gpsDeviceId: `GPS-DEMO-${n}`, gpsToken: newToken(24), status: 'ACTIVE' },
    });
  }
  console.log('Gata: linia DEMO, 14 stații, orar pe 3 tipuri de zi și 3 autobuze.');
  console.log('Simulatorul (pornit implicit) le preia în cel mult 30 de secunde.');
}

try {
  if (process.argv.includes('--remove')) await remove();
  else await seed();
} catch (e) {
  console.error('Seed eșuat:', (e as Error).message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
  process.exit();
}
