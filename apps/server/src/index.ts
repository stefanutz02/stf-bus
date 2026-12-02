import { config, ROOT_DIR } from './config';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { prisma } from './db';
import { clock } from './clock';
import { ensureAdmin, registerAuth } from './auth';
import { lineRoutes } from './routes/lines';
import { stopRoutes } from './routes/stops';
import { variantRoutes } from './routes/variants';
import { timetableRoutes } from './routes/timetables';
import { vehicleRoutes } from './routes/vehicles';
import { gpsRoutes } from './routes/gps';
import { simRoutes } from './routes/sim';
import { attachRealtime, setArrivalsProvider } from './realtime';
import { liveRoutes, tomtom } from './routes/live';
import { arrivalsForStop } from './services/eta';
import { closureRoutes } from './routes/closures';
import { kioskRoutes } from './routes/kiosks';
import { weatherRoutes } from './routes/weather';
import { geocodeRoutes } from './routes/geocode';
import { planRoutes } from './routes/plan';
import { reportRoutes } from './routes/reports';
import { startDetourExpiryJob } from './services/detours';
import { simulator } from './services/simulator';
import { traffic } from './services/traffic';

const app = Fastify({
  logger: { level: 'info', transport: undefined },
  trustProxy: true,
  // simulatorul trimite multe poziții pe secundă: nu logăm fiecare cerere
  disableRequestLogging: true,
  bodyLimit: 2 * 1024 * 1024,
});

await app.register(cors, { origin: true });
await app.register(rateLimit, { global: false });

app.setErrorHandler((err, _req, reply) => {
  if (err instanceof ZodError) {
    return reply.code(400).send({ error: err.issues.map((i) => i.message).join(' ') });
  }
  const status = (err as { statusCode?: number }).statusCode ?? 500;
  if (status >= 500) app.log.error(err);
  return reply.code(status).send({ error: status >= 500 ? 'Eroare internă de server.' : (err as Error).message });
});

app.get('/api/health', async () => ({ ok: true }));
app.get('/api/time', async () => clock.dto());

await registerAuth(app);
await app.register(lineRoutes);
await app.register(stopRoutes);
await app.register(variantRoutes);
await app.register(timetableRoutes);
await app.register(vehicleRoutes);
await app.register(gpsRoutes);
await app.register(simRoutes);
await app.register(liveRoutes);
await app.register(closureRoutes);
await app.register(kioskRoutes);
await app.register(weatherRoutes);
await app.register(geocodeRoutes);
await app.register(planRoutes);
await app.register(reportRoutes);

app.get('/api/system/status', async () => ({ clock: clock.dto(), sim: simulator.status(), traffic: traffic.status() }));

// Producție: serverul servește și aplicația web construită (npm run build)
const webDist = path.join(ROOT_DIR, 'apps/web/dist');
if (existsSync(path.join(webDist, 'index.html'))) {
  await app.register(fastifyStatic, { root: webDist, wildcard: false });
  const indexHtml = readFileSync(path.join(webDist, 'index.html'), 'utf8');
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api') || req.url.startsWith('/socket.io')) return reply.code(404).send({ error: 'Nu există.' });
    return reply.type('text/html').send(indexHtml);
  });
}

await ensureAdmin((m) => app.log.info(m));
attachRealtime(app.server);
setArrivalsProvider(arrivalsForStop);
if (tomtom) traffic.use(tomtom);
else app.log.warn('TOMTOM_API_KEY lipsește: ETA-urile folosesc profilul orar de rezervă (estimare fără trafic live).');
await app.listen({ port: config.port, host: '0.0.0.0' });
// simulatorul pornește după server, fiindcă trimite pozițiile prin HTTP la /api/gps/ingest
await simulator.init();
startDetourExpiryJob();

const shutdown = async () => {
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
