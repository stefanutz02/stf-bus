// POST /api/gps/ingest – contractul pentru dispozitive GPS (reale sau simulatorul).
//
//   Authorization: Bearer <token-ul dispozitivului>
//   { "deviceId": "GPS-104", "lat": 46.93, "lng": 26.37, "speedKmh": 31, "bearing": 120,
//     "timestamp": "2026-12-02T10:15:00Z", "source": "gps" }
//   sau în lot: { "positions": [ {…}, {…} ] }  (toate pentru același dispozitiv)
//
// Răspuns: 202 { accepted: n }. Simulatorul folosește exact acest endpoint, deci un GPS
// real îl poate înlocui fără alte schimbări.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Vehicle } from '@prisma/client';
import { prisma } from '../db';
import { tracker } from '../services/tracker';
import { bus } from '../events';
import { clock } from '../clock';

const position = z.object({
  deviceId: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  speedKmh: z.number().min(0).max(200).optional(),
  bearing: z.number().min(0).max(360).optional(),
  timestamp: z.string().datetime({ offset: true }).optional(),
});
const body = z.union([
  z.object({ positions: z.array(position).min(1).max(100), source: z.enum(['simulator', 'gps']).optional() }),
  position.extend({ source: z.enum(['simulator', 'gps']).optional() }),
]);

// cache token → vehicul (reîncărcat când se modifică flota)
let byToken: Map<string, Vehicle> | null = null;
bus.on('vehicles:changed', () => (byToken = null));
let loadedAt = 0;
async function vehicleForToken(token: string) {
  // token necunoscut: reîncărcăm (cel mult o dată la 5 s) – poate fi un vehicul adăugat din alt proces
  if (!byToken || (!byToken.has(token) && Date.now() - loadedAt > 5000)) {
    byToken = new Map((await prisma.vehicle.findMany()).map((v) => [v.gpsToken, v]));
    loadedAt = Date.now();
  }
  return byToken.get(token) ?? null;
}

// pozițiile se salvează în istoric cel mult o dată la 10 s / vehicul
const lastPersist = new Map<number, number>();
const PERSIST_EVERY_MS = 10_000;

export async function gpsRoutes(app: FastifyInstance) {
  app.post('/api/gps/ingest', { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (req, reply) => {
    const auth = req.headers.authorization ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const vehicle = token ? await vehicleForToken(token) : null;
    if (!vehicle) return reply.code(401).send({ error: 'Token de dispozitiv invalid.' });
    if (vehicle.status !== 'ACTIVE') return reply.code(403).send({ error: 'Vehiculul nu este în serviciu.' });

    const b = body.parse(req.body);
    const source = b.source ?? 'gps';
    const list = 'positions' in b ? b.positions : [b];
    let accepted = 0;
    for (const p of list) {
      if (p.deviceId !== vehicle.gpsDeviceId) continue;
      const atMs = p.timestamp ? Date.parse(p.timestamp) : clock.nowMs();
      await tracker.ingest({
        vehicleId: vehicle.id,
        fleetNumber: vehicle.fleetNumber,
        lineId: vehicle.lineId,
        lat: p.lat,
        lng: p.lng,
        bearing: p.bearing ?? 0,
        speedKmh: p.speedKmh ?? 0,
        atMs,
        source,
      });
      const last = lastPersist.get(vehicle.id) ?? 0;
      if (Date.now() - last >= PERSIST_EVERY_MS) {
        lastPersist.set(vehicle.id, Date.now());
        await prisma.vehiclePosition.create({
          data: { vehicleId: vehicle.id, lat: p.lat, lng: p.lng, speedKmh: p.speedKmh ?? 0, bearing: p.bearing ?? 0, recordedAt: new Date(atMs), source },
        });
      }
      accepted++;
    }
    if (accepted === 0) return reply.code(400).send({ error: 'deviceId nu corespunde token-ului.' });
    return reply.code(202).send({ accepted });
  });

  /** Pozițiile live (aceleași date ca pe WebSocket) */
  app.get('/api/live/vehicles', async () => tracker.liveDtos());
}

// curățăm istoricul mai vechi de 7 zile, o dată pe oră
setInterval(() => {
  prisma.vehiclePosition.deleteMany({ where: { recordedAt: { lt: new Date(Date.now() - 7 * 864e5) } } }).catch(() => {});
}, 3600e3).unref();
