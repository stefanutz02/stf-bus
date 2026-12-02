// Rapoarte „autobuzul nu a venit” – de pe ecranele din stații sau din aplicația publică.
// Anti-spam: limită pe IP, un raport / linie / stație / dispozitiv la 10 minute.
// Corelare cu GPS: a trecut vreun autobuz al liniei pe lângă stație în fereastra așteptată?
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db';
import { requireAdmin, sha256 } from '../auth';
import { optionalKiosk } from './kiosks';
import { clock } from '../clock';
import { bus } from '../events';
import { haversine } from '@stfbus/shared';

const COOLDOWN_MS = 10 * 60e3;
const NEAR_M = 120;
const ALERT_THRESHOLD = 3;

interface Verdict {
  verdict: 'BUS_SEEN' | 'NO_BUS' | 'UNKNOWN';
  detail: string;
}

/** A fost un autobuz al liniei la stație între (așteptat − 10 min) și (așteptat + 15 min)? */
async function correlate(lineId: number, stopId: number, expectedMs: number): Promise<Verdict> {
  const stop = await prisma.stop.findUnique({ where: { id: stopId } });
  if (!stop) return { verdict: 'UNKNOWN', detail: 'Stație necunoscută.' };
  const from = new Date(expectedMs - 10 * 60e3);
  const to = new Date(Math.min(clock.nowMs(), expectedMs + 15 * 60e3));
  const vehicles = await prisma.vehicle.findMany({ where: { lineId }, select: { id: true, fleetNumber: true } });
  if (!vehicles.length) return { verdict: 'UNKNOWN', detail: 'Linia nu are autobuze asignate.' };
  const positions = await prisma.vehiclePosition.findMany({
    where: { vehicleId: { in: vehicles.map((v) => v.id) }, recordedAt: { gte: from, lte: to } },
    orderBy: { recordedAt: 'asc' },
  });
  if (!positions.length) return { verdict: 'UNKNOWN', detail: 'Nicio poziție GPS a liniei în intervalul respectiv.' };
  const hit = positions.find((p) => haversine(p.lat, p.lng, stop.lat, stop.lng) <= NEAR_M);
  if (hit) {
    const fleet = vehicles.find((v) => v.id === hit.vehicleId)?.fleetNumber;
    const t = hit.recordedAt.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' });
    return { verdict: 'BUS_SEEN', detail: `GPS: autobuzul ${fleet} a trecut pe la stație la ${t}.` };
  }
  return { verdict: 'NO_BUS', detail: 'GPS: niciun autobuz al liniei nu a trecut pe la stație în intervalul așteptat.' };
}

export async function reportRoutes(app: FastifyInstance) {
  app.post('/api/reports', { preHandler: optionalKiosk, config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = z
      .object({
        lineId: z.number().int(),
        stopId: z.number().int(),
        direction: z.enum(['OUTBOUND', 'INBOUND']).optional().nullable(),
        expectedAt: z.string().datetime({ offset: true }).optional().nullable(),
      })
      .parse(req.body);
    const kiosk = req.kiosk;
    const now = clock.nowMs();
    const clientHash = kiosk ? `kiosk:${kiosk.id}` : sha256(`${req.ip}|${req.headers['user-agent'] ?? ''}`).slice(0, 32);
    const recent = await prisma.report.findFirst({
      where: { lineId: b.lineId, stopId: b.stopId, clientHash, createdAt: { gte: new Date(now - COOLDOWN_MS) } },
    });
    if (recent) return reply.code(429).send({ error: 'Ai semnalat deja această linie în ultimele 10 minute. Mulțumim!' });
    const expectedMs = b.expectedAt ? Date.parse(b.expectedAt) : now;
    const v = await correlate(b.lineId, b.stopId, expectedMs);
    const r = await prisma.report.create({
      data: {
        lineId: b.lineId,
        stopId: b.stopId,
        direction: b.direction ?? null,
        expectedAt: new Date(expectedMs),
        source: kiosk ? 'KIOSK' : 'PUBLIC',
        kioskId: kiosk?.id ?? null,
        clientHash,
        gpsVerdict: v.verdict,
        gpsDetail: v.detail,
        createdAt: new Date(now),
      },
    });
    bus.emit('system:changed', 'report');
    return { id: r.id, ok: true };
  });

  /** Lista + agregarea (3+ rapoarte pentru aceeași cursă = alertă) */
  app.get('/api/reports', { preHandler: requireAdmin }, async (req) => {
    const hours = Number((req.query as { hours?: string }).hours ?? 24);
    const since = new Date(clock.nowMs() - hours * 3600e3);
    const rows = await prisma.report.findMany({
      where: { createdAt: { gte: since } },
      include: { line: true, stop: true },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    // reevaluăm verdictele recente (autobuzul poate fi trecut după raport)
    for (const r of rows) {
      if (r.gpsVerdict !== 'BUS_SEEN' && r.expectedAt && clock.nowMs() - r.expectedAt.getTime() < 3 * 3600e3) {
        const v = await correlate(r.lineId, r.stopId, r.expectedAt.getTime());
        if (v.verdict !== r.gpsVerdict) {
          await prisma.report.update({ where: { id: r.id }, data: { gpsVerdict: v.verdict, gpsDetail: v.detail } });
          r.gpsVerdict = v.verdict;
          r.gpsDetail = v.detail;
        }
      }
    }
    const list = rows.map((r) => ({
      id: r.id,
      lineId: r.lineId,
      lineCode: r.line.code,
      color: r.direction === 'INBOUND' ? r.line.colorInbound : r.line.colorOutbound,
      stopId: r.stopId,
      stopName: r.stop.name,
      direction: r.direction,
      expectedAt: r.expectedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      source: r.source,
      gpsVerdict: r.gpsVerdict,
      gpsDetail: r.gpsDetail,
    }));
    // grupare: aceeași linie + stație + sens, cursa așteptată în aceeași fereastră de 15 minute
    const groups = new Map<string, typeof list>();
    for (const r of list) {
      const bucket = Math.floor(Date.parse(r.expectedAt ?? r.createdAt) / (15 * 60e3));
      const k = `${r.lineId}:${r.stopId}:${r.direction ?? '-'}:${bucket}`;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    const aggregates = [...groups.values()]
      .map((g) => ({
        key: `${g[0].lineId}:${g[0].stopId}:${g[0].direction}:${g[0].expectedAt}`,
        lineCode: g[0].lineCode,
        color: g[0].color,
        stopName: g[0].stopName,
        direction: g[0].direction,
        expectedAt: g[g.length - 1].expectedAt,
        count: g.length,
        alert: g.length >= ALERT_THRESHOLD,
        gpsVerdict: g.some((r) => r.gpsVerdict === 'BUS_SEEN') ? 'BUS_SEEN' : g.every((r) => r.gpsVerdict === 'UNKNOWN') ? 'UNKNOWN' : 'NO_BUS',
        gpsDetail: g.find((r) => r.gpsVerdict === 'BUS_SEEN')?.gpsDetail ?? g[0].gpsDetail,
        lastAt: g[0].createdAt,
      }))
      .sort((a, b) => Number(b.alert) - Number(a.alert) || b.lastAt.localeCompare(a.lastAt));
    return { reports: list, aggregates, threshold: ALERT_THRESHOLD };
  });
}
