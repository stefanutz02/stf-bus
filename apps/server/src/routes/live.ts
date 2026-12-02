import type { FastifyInstance } from 'fastify';
import { requireAdmin } from '../auth';
import { arrivalsForStop } from '../services/eta';
import { traffic } from '../services/traffic';
import { TomTomProvider } from '../services/traffic/tomtom';
import { config } from '../config';

export const tomtom = config.tomtomKey ? new TomTomProvider() : null;

export async function liveRoutes(app: FastifyInstance) {
  /** Sosirile estimate într-o stație (public; folosit de kiosk și aplicație) */
  app.get('/api/stops/:id/arrivals', async (req) => {
    const id = Number((req.params as { id: string }).id);
    return arrivalsForStop(id);
  });

  app.get('/api/traffic/status', async () => traffic.status());

  /** Punctele de trafic eșantionate (pentru harta din dispecerat) */
  app.get('/api/traffic/samples', { preHandler: requireAdmin }, async () => ({
    status: traffic.status(),
    samples: tomtom?.samples() ?? [],
    incidents: tomtom?.incidentList() ?? [],
  }));
}
