import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db';
import { requireAdmin } from '../auth';
import { stopDto } from '../dto';
import { network } from '../services/network';

const stopBody = z.object({
  name: z.string().trim().min(2, 'Numele stației e obligatoriu.').max(80),
  code: z.string().trim().max(12).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  bearing: z.number().min(0).max(360).nullable().optional(),
  streetSide: z.enum(['right', 'left']).optional(),
  hasShelter: z.boolean().optional(),
  hasSmartScreen: z.boolean().optional(),
  active: z.boolean().optional(),
  notes: z.string().max(500).nullable().optional(),
});

async function nextStopCode(): Promise<string> {
  const all = await prisma.stop.findMany({ select: { code: true } });
  let max = 0;
  for (const { code } of all) {
    const m = code.match(/^S(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `S${String(max + 1).padStart(3, '0')}`;
}

export async function stopRoutes(app: FastifyInstance) {
  app.get('/api/stops', async (req) => {
    const q = String((req.query as { q?: string }).q ?? '').trim();
    const stops = await prisma.stop.findMany({ orderBy: { name: 'asc' } });
    const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    const filtered = q ? stops.filter((s) => norm(`${s.name} ${s.code}`).includes(norm(q))) : stops;
    return filtered.map(stopDto);
  });

  app.get('/api/stops/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const stop = await prisma.stop.findUnique({ where: { id } });
    if (!stop) return reply.code(404).send({ error: 'Stația nu există.' });
    const variants = await prisma.routeVariantStop.findMany({
      where: { stopId: id, variant: { status: 'ACTIVE' } },
      include: { variant: { include: { line: true } } },
    });
    const lines = new Map<number, { id: number; code: string; color: string; direction: string }>();
    for (const vs of variants) {
      const l = vs.variant.line;
      lines.set(l.id * 10 + (vs.variant.direction === 'OUTBOUND' ? 0 : 1), {
        id: l.id,
        code: l.code,
        direction: vs.variant.direction,
        color: vs.variant.direction === 'OUTBOUND' ? l.colorOutbound : l.colorInbound,
      });
    }
    return { ...stopDto(stop), lines: [...lines.values()] };
  });

  app.post('/api/stops', { preHandler: requireAdmin }, async (req, reply) => {
    const body = stopBody.parse(req.body);
    const code = (body.code?.toUpperCase() || (await nextStopCode())).trim();
    if (await prisma.stop.findUnique({ where: { code } })) return reply.code(409).send({ error: `Codul ${code} e deja folosit.` });
    const stop = await prisma.stop.create({ data: { ...body, code } });
    network.invalidate('stop');
    return stopDto(stop);
  });

  app.patch('/api/stops/:id', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    const body = stopBody.partial().parse(req.body);
    const stop = await prisma.stop.update({ where: { id }, data: { ...body, code: body.code?.toUpperCase() } });
    network.invalidate('stop');
    return stopDto(stop);
  });

  /** Editare în masă: aceleași câmpuri aplicate pe mai multe stații */
  app.post('/api/stops/bulk', { preHandler: requireAdmin }, async (req) => {
    const body = z
      .object({
        ids: z.array(z.number().int()).min(1),
        patch: stopBody.pick({ streetSide: true, hasShelter: true, hasSmartScreen: true, active: true }).partial(),
        delete: z.boolean().optional(),
      })
      .parse(req.body);
    if (body.delete) await prisma.stop.deleteMany({ where: { id: { in: body.ids } } });
    else await prisma.stop.updateMany({ where: { id: { in: body.ids } }, data: body.patch });
    network.invalidate('stop');
    return { ok: true, count: body.ids.length };
  });

  app.delete('/api/stops/:id', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    await prisma.stop.delete({ where: { id } });
    network.invalidate('stop');
    return { ok: true };
  });
}
