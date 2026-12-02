import { config } from './config';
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

const app = Fastify({
  logger: { level: 'info', transport: undefined },
  trustProxy: true,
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

await ensureAdmin((m) => app.log.info(m));
await app.listen({ port: config.port, host: '0.0.0.0' });

const shutdown = async () => {
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
