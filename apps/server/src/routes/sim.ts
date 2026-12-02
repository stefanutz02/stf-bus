import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAdmin } from '../auth';
import { simulator } from '../services/simulator';

export async function simRoutes(app: FastifyInstance) {
  app.get('/api/sim', async () => ({ ...simulator.status(), buses: simulator.vehicles() }));
  app.post('/api/sim/start', { preHandler: requireAdmin }, async () => (await simulator.start(), simulator.status()));
  app.post('/api/sim/pause', { preHandler: requireAdmin }, async () => (await simulator.pause(), simulator.status()));
  app.post('/api/sim/stop', { preHandler: requireAdmin }, async () => (await simulator.stop(), simulator.status()));
  app.post('/api/sim/reset', { preHandler: requireAdmin }, async () => (await simulator.reset(), simulator.status()));
  app.post('/api/sim/speed', { preHandler: requireAdmin }, async (req) => {
    const { speed } = z.object({ speed: z.number().int().min(1).max(30) }).parse(req.body);
    await simulator.setSpeed(speed);
    return simulator.status();
  });
}
