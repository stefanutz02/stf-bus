import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { LngLat } from '@stfbus/shared';
import { prisma, parseJson } from '../db';
import { requireAdmin } from '../auth';
import { variantDto } from '../dto';
import { analyzeClosure, applyClosure, bufferLine, cancelClosure, getProposal } from '../services/detours';
import { routeThrough } from '../services/routing';

const lngLat = z.tuple([z.number(), z.number()]);
const closureBody = z.object({
  name: z.string().trim().min(2, 'Dă un nume închiderii (ex. „Centrul închis”).').max(80),
  reason: z.string().trim().max(200).optional().nullable(),
  kind: z.enum(['POLYGON', 'STREET']),
  ring: z.array(lngLat).min(4, 'Zona are nevoie de cel puțin trei colțuri.'),
  validFrom: z.string().datetime({ offset: true }),
  validTo: z.string().datetime({ offset: true }),
});

export async function closureRoutes(app: FastifyInstance) {
  app.get('/api/closures', { preHandler: requireAdmin }, async () => {
    const rows = await prisma.closure.findMany({
      orderBy: { createdAt: 'desc' },
      include: { variants: { where: { kind: 'DETOUR' }, include: { stops: true } } },
    });
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      reason: c.reason,
      kind: c.kind,
      ring: parseJson<{ coordinates: LngLat[][] }>(c.geometry, { coordinates: [[]] }).coordinates[0],
      validFrom: c.validFrom.toISOString(),
      validTo: c.validTo.toISOString(),
      status: c.status,
      detours: c.variants.map(variantDto),
    }));
  });

  /** Închidere de tronson: traseul pe stradă între două puncte, „lărgit” într-un poligon */
  app.post('/api/closures/street-preview', { preHandler: requireAdmin }, async (req, reply) => {
    const { from, to } = z.object({ from: lngLat, to: lngLat }).parse(req.body);
    try {
      const r = await routeThrough([from as LngLat, to as LngLat]);
      return { path: r.geometry, ring: bufferLine(r.geometry) };
    } catch (e) {
      return reply.code(502).send({ error: `Nu am găsit strada dintre cele două puncte: ${(e as Error).message}` });
    }
  });

  app.post('/api/closures', { preHandler: requireAdmin }, async (req, reply) => {
    const b = closureBody.parse(req.body);
    if (Date.parse(b.validTo) <= Date.parse(b.validFrom)) return reply.code(400).send({ error: 'Sfârșitul intervalului trebuie să fie după început.' });
    const ring = [...b.ring];
    const [fx, fy] = ring[0];
    const [lx, ly] = ring[ring.length - 1];
    if (fx !== lx || fy !== ly) ring.push(ring[0]);
    const c = await prisma.closure.create({
      data: {
        name: b.name,
        reason: b.reason ?? null,
        kind: b.kind,
        geometry: JSON.stringify({ type: 'Polygon', coordinates: [ring] }),
        validFrom: new Date(b.validFrom),
        validTo: new Date(b.validTo),
        status: 'DRAFT',
      },
    });
    return { id: c.id, proposal: await analyzeClosure(c.id) };
  });

  app.post('/api/closures/:id/analyze', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    return analyzeClosure(id);
  });

  app.get('/api/closures/:id/proposal', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    return getProposal(id) ?? analyzeClosure(id);
  });

  app.post('/api/closures/:id/apply', { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const { choices } = z
      .object({
        choices: z.array(
          z.object({
            variantId: z.number().int(),
            tempStops: z.array(z.object({ forStopId: z.number().int(), name: z.string().min(1), lat: z.number(), lng: z.number() })).default([]),
          }),
        ),
      })
      .parse(req.body);
    if (!choices.length) return reply.code(400).send({ error: 'Alege cel puțin o linie de deviat.' });
    return applyClosure(id, choices);
  });

  app.post('/api/closures/:id/cancel', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    await cancelClosure(id);
    return { ok: true };
  });

  app.delete('/api/closures/:id', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    await cancelClosure(id).catch(() => {});
    await prisma.closure.delete({ where: { id } });
    return { ok: true };
  });
}
