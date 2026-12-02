import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Vehicle } from '@prisma/client';
import { prisma } from '../db';
import { newToken, requireAdmin } from '../auth';
import { bus } from '../events';

const body = z.object({
  fleetNumber: z.string().trim().min(1, 'Numărul de parc e obligatoriu.').max(16),
  plate: z.string().trim().min(4, 'Numărul de înmatriculare e obligatoriu.').max(16).transform((s) => s.toUpperCase()),
  lineId: z.number().int().nullable().optional(),
  gpsDeviceId: z.string().trim().max(64).optional(),
  status: z.enum(['ACTIVE', 'MAINTENANCE', 'INACTIVE']).optional(),
});

export const vehicleDto = (v: Vehicle, withToken = false) => ({
  id: v.id,
  fleetNumber: v.fleetNumber,
  plate: v.plate,
  lineId: v.lineId,
  gpsDeviceId: v.gpsDeviceId,
  status: v.status,
  ...(withToken ? { gpsToken: v.gpsToken } : {}),
});

export async function vehicleRoutes(app: FastifyInstance) {
  app.get('/api/vehicles', { preHandler: requireAdmin }, async () => {
    const rows = await prisma.vehicle.findMany({ orderBy: { fleetNumber: 'asc' } });
    return rows.map((v) => vehicleDto(v, true));
  });

  app.post('/api/vehicles', { preHandler: requireAdmin }, async (req, reply) => {
    const b = body.parse(req.body);
    const gpsDeviceId = b.gpsDeviceId || `GPS-${b.fleetNumber}`;
    const clash = await prisma.vehicle.findFirst({
      where: { OR: [{ fleetNumber: b.fleetNumber }, { plate: b.plate }, { gpsDeviceId }] },
    });
    if (clash) return reply.code(409).send({ error: 'Număr de parc, înmatriculare sau ID GPS deja folosit.' });
    const v = await prisma.vehicle.create({ data: { ...b, gpsDeviceId, gpsToken: newToken(24) } });
    bus.emit('vehicles:changed');
    return vehicleDto(v, true);
  });

  app.patch('/api/vehicles/:id', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    const b = body.partial().parse(req.body);
    const v = await prisma.vehicle.update({ where: { id }, data: b });
    bus.emit('vehicles:changed');
    return vehicleDto(v, true);
  });

  app.post('/api/vehicles/:id/regenerate-token', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    const v = await prisma.vehicle.update({ where: { id }, data: { gpsToken: newToken(24) } });
    bus.emit('vehicles:changed');
    return vehicleDto(v, true);
  });

  app.delete('/api/vehicles/:id', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    await prisma.vehicle.delete({ where: { id } });
    bus.emit('vehicles:changed');
    return { ok: true };
  });

  /** Istoricul pozițiilor (implicit ultimele 2 ore) */
  app.get('/api/vehicles/:id/history', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    const q = req.query as { from?: string; to?: string };
    const to = q.to ? new Date(q.to) : new Date(Date.now() + 864e5);
    const from = q.from ? new Date(q.from) : new Date(0);
    const rows = await prisma.vehiclePosition.findMany({
      where: { vehicleId: id, recordedAt: { gte: from, lte: to } },
      orderBy: { recordedAt: 'desc' },
      take: 2000,
    });
    return rows.reverse().map((p) => ({
      lat: p.lat, lng: p.lng, speedKmh: p.speedKmh, bearing: p.bearing, at: p.recordedAt.toISOString(), source: p.source,
    }));
  });
}
