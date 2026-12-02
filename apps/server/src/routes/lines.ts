import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { checkLineColor, colorDistance } from '@stfbus/shared';
import { prisma } from '../db';
import { requireAdmin } from '../auth';
import { lineDto } from '../dto';
import { network } from '../services/network';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Culoare invalidă (format #RRGGBB).');
const lineBody = z.object({
  code: z.string().trim().min(1, 'Codul liniei e obligatoriu.').max(8).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(2, 'Numele liniei e obligatoriu.').max(80),
  colorOutbound: hex,
  colorInbound: hex,
  active: z.boolean().optional(),
});

function colorWarnings(a: string, b: string) {
  const out = [...checkLineColor(a).warnings.map((w) => `Tur: ${w}`), ...checkLineColor(b).warnings.map((w) => `Retur: ${w}`)];
  if (colorDistance(a, b) < 80) out.push('Culorile de tur și retur sunt prea asemănătoare – alege două culori distincte.');
  return out;
}

export async function lineRoutes(app: FastifyInstance) {
  app.get('/api/lines', async () => {
    const lines = await prisma.line.findMany({ orderBy: { code: 'asc' } });
    return lines.map(lineDto);
  });

  app.get('/api/lines/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const line = await prisma.line.findUnique({ where: { id } });
    if (!line) return reply.code(404).send({ error: 'Linia nu există.' });
    return lineDto(line);
  });

  app.post('/api/lines', { preHandler: requireAdmin }, async (req, reply) => {
    const body = lineBody.parse(req.body);
    const warnings = colorWarnings(body.colorOutbound, body.colorInbound);
    if (colorDistance(body.colorOutbound, body.colorInbound) < 80) return reply.code(400).send({ error: warnings.at(-1) });
    if (await prisma.line.findUnique({ where: { code: body.code } }))
      return reply.code(409).send({ error: `Există deja linia ${body.code}.` });
    const line = await prisma.line.create({ data: body });
    network.invalidate('line');
    return { ...lineDto(line), warnings };
  });

  app.patch('/api/lines/:id', { preHandler: requireAdmin }, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const body = lineBody.partial().parse(req.body);
    const cur = await prisma.line.findUnique({ where: { id } });
    if (!cur) return reply.code(404).send({ error: 'Linia nu există.' });
    const a = body.colorOutbound ?? cur.colorOutbound;
    const b = body.colorInbound ?? cur.colorInbound;
    if (colorDistance(a, b) < 80) return reply.code(400).send({ error: 'Culorile de tur și retur sunt prea asemănătoare.' });
    const line = await prisma.line.update({ where: { id }, data: body });
    network.invalidate('line');
    return { ...lineDto(line), warnings: colorWarnings(a, b) };
  });

  app.delete('/api/lines/:id', { preHandler: requireAdmin }, async (req) => {
    const id = Number((req.params as { id: string }).id);
    await prisma.line.delete({ where: { id } });
    network.invalidate('line');
    return { ok: true };
  });
}
