import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db';
import { plan } from '../services/planner';

const q = z.object({
  fromStop: z.coerce.number().int().optional(),
  fromLat: z.coerce.number().optional(),
  fromLng: z.coerce.number().optional(),
  fromName: z.string().max(120).optional(),
  toStop: z.coerce.number().int().optional(),
  toLat: z.coerce.number().optional(),
  toLng: z.coerce.number().optional(),
  toName: z.string().max(120).optional(),
});

/**
 * GET /api/plan?fromStop=12&toLat=46.93&toLng=26.37&toName=Spital
 * sau fromLat/fromLng (geolocație) și toStop.
 */
export async function planRoutes(app: FastifyInstance) {
  app.get('/api/plan', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const p = q.parse(req.query);
    const place = async (stopId?: number, lat?: number, lng?: number, name?: string) => {
      if (stopId) {
        const s = await prisma.stop.findUnique({ where: { id: stopId } });
        if (s) return { name: s.name, lat: s.lat, lng: s.lng, stopId: s.id };
      }
      if (lat != null && lng != null) return { name: name || 'Punct pe hartă', lat, lng };
      return null;
    };
    const from = await place(p.fromStop, p.fromLat, p.fromLng, p.fromName || 'Locația ta');
    const to = await place(p.toStop, p.toLat, p.toLng, p.toName);
    if (!from || !to) return reply.code(400).send({ error: 'Alege punctul de plecare și destinația.' });
    return plan(from, to);
  });
}
