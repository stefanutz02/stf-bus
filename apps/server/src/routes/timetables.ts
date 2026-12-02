import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { hhmmToMinutes, minutesToHhmm } from '@stfbus/shared';
import { prisma, parseJson } from '../db';
import { requireAdmin } from '../auth';
import { bus } from '../events';

const body = z.object({
  lineId: z.number().int(),
  direction: z.enum(['OUTBOUND', 'INBOUND']),
  dayType: z.enum(['WEEKDAY', 'SATURDAY', 'SUNDAY']),
  departures: z.array(z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, 'Ora trebuie să fie HH:MM.')).max(500),
});

export async function timetableRoutes(app: FastifyInstance) {
  app.get('/api/lines/:id/timetables', async (req) => {
    const lineId = Number((req.params as { id: string }).id);
    const rows = await prisma.timetable.findMany({ where: { lineId } });
    return rows.map((r) => ({
      id: r.id,
      lineId: r.lineId,
      direction: r.direction,
      dayType: r.dayType,
      departures: parseJson<string[]>(r.departures, []),
      updatedAt: r.updatedAt.toISOString(),
    }));
  });

  app.put('/api/timetables', { preHandler: requireAdmin }, async (req) => {
    const b = body.parse(req.body);
    // normalizăm, eliminăm duplicatele și sortăm
    const deps = [...new Set(b.departures.map((d) => minutesToHhmm(hhmmToMinutes(d))))].sort();
    const row = await prisma.timetable.upsert({
      where: { lineId_direction_dayType: { lineId: b.lineId, direction: b.direction, dayType: b.dayType } },
      create: { ...b, departures: JSON.stringify(deps) },
      update: { departures: JSON.stringify(deps) },
    });
    bus.emit('timetable:changed', b.lineId);
    return { id: row.id, ...b, departures: deps };
  });
}

/** Cache simplu pentru orare (citit des de simulator și ETA) */
const cache = new Map<string, string[]>();
let loaded = false;
let loadedAt = 0;
bus.on('timetable:changed', () => {
  loaded = false;
});

export async function getDepartures(lineId: number, direction: string, dayType: string): Promise<string[]> {
  if (!loaded || Date.now() - loadedAt > 60_000) {
    cache.clear();
    for (const r of await prisma.timetable.findMany()) cache.set(`${r.lineId}:${r.direction}:${r.dayType}`, parseJson(r.departures, []));
    loaded = true;
    loadedAt = Date.now();
  }
  return cache.get(`${lineId}:${direction}:${dayType}`) ?? [];
}
