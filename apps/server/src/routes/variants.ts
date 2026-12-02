import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db';
import { requireAdmin } from '../auth';
import { variantDto } from '../dto';
import { network } from '../services/network';
import { computeVariantGeometry } from '../services/variantGeometry';

const saveBody = z.object({
  stopIds: z.array(z.number().int()).max(120),
  viaPoints: z
    .array(z.object({ afterIndex: z.number().int().min(0), lat: z.number(), lng: z.number() }))
    .max(60)
    .default([]),
});

export async function variantRoutes(app: FastifyInstance) {
  /** Toate variantele unei linii (normale, devieri, ciorne) */
  app.get('/api/lines/:id/variants', async (req) => {
    const lineId = Number((req.params as { id: string }).id);
    const rows = await prisma.routeVariant.findMany({
      where: { lineId, status: { not: 'ARCHIVED' } },
      include: { stops: true },
      orderBy: [{ kind: 'asc' }, { direction: 'asc' }, { id: 'desc' }],
    });
    return rows.map(variantDto);
  });

  app.get('/api/variants/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const v = await prisma.routeVariant.findUnique({ where: { id }, include: { stops: true } });
    if (!v) return reply.code(404).send({ error: 'Varianta nu există.' });
    return variantDto(v);
  });

  /**
   * Salvează lista ordonată de stații a variantei normale (tur/retur) a unei linii.
   * Geometria se recalculează separat (POST /api/variants/:id/route).
   */
  app.put('/api/lines/:id/variants/:direction', { preHandler: requireAdmin }, async (req, reply) => {
    const { id, direction } = req.params as { id: string; direction: string };
    const lineId = Number(id);
    if (direction !== 'OUTBOUND' && direction !== 'INBOUND') return reply.code(400).send({ error: 'Sens invalid.' });
    const b = saveBody.parse(req.body);
    let v = await prisma.routeVariant.findFirst({ where: { lineId, direction, kind: 'NORMAL', status: { not: 'ARCHIVED' } } });
    const data = { viaPoints: JSON.stringify(b.viaPoints) };
    v = v
      ? await prisma.routeVariant.update({ where: { id: v.id }, data })
      : await prisma.routeVariant.create({ data: { lineId, direction, kind: 'NORMAL', status: 'DRAFT', ...data } });
    await prisma.$transaction([
      prisma.routeVariantStop.deleteMany({ where: { variantId: v.id } }),
      prisma.routeVariantStop.createMany({ data: b.stopIds.map((stopId, seq) => ({ variantId: v!.id, stopId, seq })) }),
    ]);
    network.invalidate('variant');
    const full = await prisma.routeVariant.findUniqueOrThrow({ where: { id: v.id }, include: { stops: true } });
    return variantDto(full);
  });

  app.post('/api/variants/:id/status', { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const { status } = z.object({ status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']) }).parse(req.body);
    const v = await prisma.routeVariant.findUnique({ where: { id } });
    if (!v) return reply.code(404).send({ error: 'Varianta nu există.' });
    if (status === 'ACTIVE' && !v.geometry) return reply.code(400).send({ error: 'Calculează mai întâi traseul pe străzi.' });
    const updated = await prisma.routeVariant.update({ where: { id }, data: { status }, include: { stops: true } });
    network.invalidate('variant');
    return variantDto(updated);
  });

  /** Calculează traseul pe străzi prin stațiile variantei (și punctele de trecere) */
  app.post('/api/variants/:id/route', { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const { activate } = z.object({ activate: z.boolean().optional() }).parse(req.body ?? {});
    try {
      const r = await computeVariantGeometry(id);
      if (activate) await prisma.routeVariant.update({ where: { id }, data: { status: 'ACTIVE' } });
      network.invalidate('variant');
      const v = await prisma.routeVariant.findUniqueOrThrow({ where: { id }, include: { stops: true } });
      return { variant: variantDto(v), provider: r.provider, warning: r.warning ?? null };
    } catch (e) {
      return reply.code(502).send({ error: `Nu am putut calcula traseul: ${(e as Error).message}` });
    }
  });

  app.get('/api/network', async () => network.dto());
}
