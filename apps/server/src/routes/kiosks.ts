// Ecranele din stații (kiosk).
// Configurare: un admin alege stația → se generează un token de dispozitiv care NU expiră
// (se poate doar revoca din admin). Serverul păstrează numai hash-ul token-ului.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { KioskDevice } from '@prisma/client';
import { prisma } from '../db';
import { newToken, requireAdmin, sha256 } from '../auth';
import { stopDto } from '../dto';
import { config } from '../config';
import { bus } from '../events';
import { network } from '../services/network';

declare module 'fastify' {
  interface FastifyRequest {
    kiosk?: KioskDevice;
  }
}

const ONLINE_MS = 150_000;

export async function requireKiosk(req: FastifyRequest, reply: FastifyReply) {
  const auth = req.headers.authorization ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const kiosk = token ? await prisma.kioskDevice.findUnique({ where: { tokenHash: sha256(token) } }) : null;
  if (!kiosk) return reply.code(401).send({ error: 'Dispozitiv necunoscut.', code: 'UNKNOWN' });
  if (kiosk.revokedAt) return reply.code(401).send({ error: 'Acest ecran a fost revocat din administrare.', code: 'REVOKED' });
  req.kiosk = kiosk;
}

/** Token de kiosk opțional (rapoartele pot veni și din aplicația publică) */
export async function optionalKiosk(req: FastifyRequest) {
  const auth = req.headers.authorization ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return;
  const kiosk = await prisma.kioskDevice.findUnique({ where: { tokenHash: sha256(token) } });
  if (kiosk && !kiosk.revokedAt) req.kiosk = kiosk;
}

export async function kioskRoutes(app: FastifyInstance) {
  app.get('/api/kiosks', { preHandler: requireAdmin }, async () => {
    const rows = await prisma.kioskDevice.findMany({ include: { stop: true }, orderBy: { createdAt: 'desc' } });
    return rows.map((k) => ({
      id: k.id,
      name: k.name,
      stopId: k.stopId,
      stopName: k.stop.name,
      stopCode: k.stop.code,
      createdAt: k.createdAt.toISOString(),
      revokedAt: k.revokedAt?.toISOString() ?? null,
      lastHeartbeatAt: k.lastHeartbeatAt?.toISOString() ?? null,
      online: !k.revokedAt && !!k.lastHeartbeatAt && Date.now() - k.lastHeartbeatAt.getTime() < ONLINE_MS,
      lastIp: k.lastIp,
      userAgent: k.userAgent,
    }));
  });

  /** Configurarea unui ecran: întoarce token-ul în clar O SINGURĂ DATĂ */
  app.post('/api/kiosks', { preHandler: requireAdmin }, async (req, reply) => {
    const b = z.object({ stopId: z.number().int(), name: z.string().trim().max(60).optional() }).parse(req.body);
    const stop = await prisma.stop.findUnique({ where: { id: b.stopId } });
    if (!stop) return reply.code(404).send({ error: 'Stația nu există.' });
    const token = `kiosk_${newToken(32)}`;
    const k = await prisma.kioskDevice.create({
      data: { stopId: stop.id, name: b.name || `Ecran ${stop.name}`, tokenHash: sha256(token), lastHeartbeatAt: new Date(), lastIp: req.ip, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 200) },
    });
    if (!stop.hasSmartScreen) await prisma.stop.update({ where: { id: stop.id }, data: { hasSmartScreen: true } });
    network.invalidate('kiosk');
    bus.emit('system:changed', 'kiosk');
    return { id: k.id, token, stop: stopDto(stop) };
  });

  app.post('/api/kiosks/:id/revoke', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    await prisma.kioskDevice.update({ where: { id }, data: { revokedAt: new Date() } });
    bus.emit('system:changed', 'kiosk');
    return { ok: true };
  });

  app.delete('/api/kiosks/:id', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    await prisma.kioskDevice.delete({ where: { id } });
    return { ok: true };
  });

  /** Ce stație afișează acest ecran */
  app.get('/api/kiosk/me', { preHandler: requireKiosk }, async (req) => {
    const k = req.kiosk!;
    const stop = await prisma.stop.findUniqueOrThrow({ where: { id: k.stopId } });
    const snap = await network.get();
    const lines = new Map<number, { id: number; code: string; color: string }>();
    for (const v of snap.active) {
      if (v.stopPoints.some((s) => s.stopId === stop.id)) lines.set(v.lineId, { id: v.lineId, code: v.line.code, color: v.color });
    }
    return {
      kiosk: { id: k.id, name: k.name },
      stop: stopDto(stop),
      lines: [...lines.values()].sort((a, b) => a.code.localeCompare(b.code, 'ro', { numeric: true })),
      publicAppUrl: config.publicAppUrl || null,
    };
  });

  app.post('/api/kiosk/heartbeat', { preHandler: requireKiosk }, async (req) => {
    const k = req.kiosk!;
    await prisma.kioskDevice.update({
      where: { id: k.id },
      data: { lastHeartbeatAt: new Date(), lastIp: req.ip, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 200) },
    });
    return { ok: true, serverTime: new Date().toISOString() };
  });
}
