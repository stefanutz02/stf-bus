import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fastifyJwt from '@fastify/jwt';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { config } from './config';
import { prisma } from './db';

export interface AdminClaims {
  sub: number;
  email: string;
  name: string;
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AdminClaims;
    user: AdminClaims;
  }
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

export async function registerAuth(app: FastifyInstance) {
  await app.register(fastifyJwt, { secret: config.jwtSecret, sign: { expiresIn: '12h' } });

  app.post('/api/auth/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = req.body as { email?: string; password?: string };
    const user = await prisma.user.findUnique({ where: { email: String(body?.email ?? '').toLowerCase().trim() } });
    if (!user || !(await bcrypt.compare(String(body?.password ?? ''), user.passwordHash))) {
      return reply.code(401).send({ error: 'Email sau parolă greșită.' });
    }
    const token = app.jwt.sign({ sub: user.id, email: user.email, name: user.name });
    return { token, user: { id: user.id, email: user.email, name: user.name } };
  });

  app.get('/api/auth/me', { preHandler: requireAdmin }, async (req) => ({ user: req.user }));
}

export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  try {
    await req.jwtVerify();
  } catch {
    return reply.code(401).send({ error: 'Autentificare necesară.' });
  }
}

/** Creează contul admin din .env dacă nu există niciun utilizator */
export async function ensureAdmin(log: (m: string) => void) {
  const count = await prisma.user.count();
  if (count > 0) return;
  await prisma.user.create({
    data: {
      email: config.admin.email.toLowerCase(),
      name: config.admin.name,
      passwordHash: await bcrypt.hash(config.admin.password, 10),
    },
  });
  log(`Cont admin creat: ${config.admin.email} (parola din ADMIN_PASSWORD).`);
}
