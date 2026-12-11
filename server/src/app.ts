import compress from '@fastify/compress';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';

import { AuthService, type User } from './auth.ts';
import { ANDROID_ORIGIN, type Config } from './config.ts';
import { sameText } from './crypto.ts';
import type { Pool } from './db.ts';
import { ApiError, badRequest, forbidden } from './errors.ts';
import { parseChanges, SyncService } from './sync.ts';
import { UserService } from './users.ts';

export const VERSION = '2.0.0';

type Body = Record<string, unknown>;

const bodyOf = (req: FastifyRequest): Body => {
  const b = req.body;
  if (typeof b !== 'object' || b === null || Array.isArray(b)) throw badRequest('The request is not valid');
  return b as Body;
};

const tokenOf = (req: FastifyRequest): string => /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function buildApp(config: Config, pool: Pool): Promise<FastifyInstance> {
  const app = Fastify({
    logger: config.logger ? { level: 'info' } : false,
    trustProxy: true,
    bodyLimit: 8 * 1024 * 1024,
  });
  const auth = new AuthService(pool, config.sessionDays);
  const users = new UserService(pool);
  const sync = new SyncService(pool);

  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, {
    origin: [...config.corsOrigins, ANDROID_ORIGIN],
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['content-type', 'authorization'],
    maxAge: 86_400,
  });
  await app.register(compress, { threshold: 1024 });
  await app.register(rateLimit, {
    max: config.rateLimit,
    timeWindow: '1 minute',
    // Render sits behind Cloudflare, which always sets this header itself, so it can't be faked there.
    keyGenerator: (req) => String(req.headers['cf-connecting-ip'] ?? req.ip),
    errorResponseBuilder: () => new ApiError(429, 'rate_limited', 'Too many requests. Wait a minute and try again.'),
  });

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, req, reply) => {
    if (err instanceof ApiError) return reply.code(err.status).send({ error: err.code, message: err.message });
    if (err.statusCode && err.statusCode < 500) {
      return reply.code(err.statusCode).send({ error: err.code ?? 'bad_request', message: 'The request is not valid' });
    }
    req.log.error(err);
    return reply.code(500).send({ error: 'server_error', message: 'Something went wrong on the server. Try again.' });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found', message: 'Not found' }));
  // Answers carry business data: no shared cache may keep them.
  app.addHook('onSend', async (_req, reply) => void reply.header('cache-control', 'no-store'));

  /* ---------- Open routes ---------- */

  app.get('/', async () => ({ app: 'BoreTrack API', version: VERSION }));
  // Does not touch the database, so health checks let it sleep.
  app.get('/api/health', { config: { rateLimit: false } }, async () => ({
    ok: true,
    version: VERSION,
    signupCodeRequired: config.signupCode !== '',
  }));
  app.get('/api/ready', async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });

  const strict = { config: { rateLimit: { max: Math.ceil(config.rateLimit / 10), timeWindow: '1 minute' } } };
  const deviceOf = (req: FastifyRequest) => req.headers['user-agent'];

  app.post('/api/auth/signup', strict, async (req, reply) => {
    const b = bodyOf(req);
    if (config.signupCode && !sameText(String(b['signupCode'] ?? '').trim(), config.signupCode)) {
      throw forbidden('The sign-up code is not right. Ask whoever runs this server for it.', 'bad_signup_code');
    }
    reply.code(201);
    return auth.signUp({
      company: b['company'],
      name: b['name'],
      phone: b['phone'],
      password: b['password'],
      device: deviceOf(req),
    });
  });
  app.post('/api/auth/login', strict, async (req) => {
    const b = bodyOf(req);
    return auth.signIn(b['phone'], b['password'], deviceOf(req));
  });
  app.post('/api/auth/recover', strict, async (req) => {
    const b = bodyOf(req);
    return auth.recover(b['phone'], b['code'], b['password'], deviceOf(req));
  });

  /* ---------- Signed in ---------- */

  const signedIn = async (req: FastifyRequest): Promise<User> => {
    const user = await auth.authenticate(tokenOf(req));
    if (!user) throw new ApiError(401, 'signed_out', 'Please sign in again.');
    return user;
  };
  /** For routes that need the person to have replaced the password the owner gave them. */
  const ready = async (req: FastifyRequest): Promise<User> => {
    const user = await signedIn(req);
    if (user.mustChangePassword) throw forbidden('Choose your own password first.', 'must_change_password');
    return user;
  };
  const owner = async (req: FastifyRequest): Promise<User> => {
    const user = await ready(req);
    if (user.role !== 'owner') throw forbidden('Only the owner can do this.');
    return user;
  };
  const idOf = (req: FastifyRequest): string => {
    const id = (req.params as { id: string }).id;
    if (!UUID.test(id)) throw new ApiError(404, 'not_found', 'That sign-in no longer exists.');
    return id;
  };
  const noContent = (reply: FastifyReply) => reply.code(204).send();

  app.get('/api/me', async (req) => ({ user: await signedIn(req) }));
  app.post('/api/auth/logout', async (req, reply) => {
    await auth.signOut(tokenOf(req));
    return noContent(reply);
  });
  app.post('/api/me/password', strict, async (req, reply) => {
    const user = await signedIn(req);
    const b = bodyOf(req);
    await auth.changePassword(user, tokenOf(req), b['current'], b['next']);
    return noContent(reply);
  });
  app.post('/api/me/recovery-code', strict, async (req) => {
    const user = await ready(req);
    return { recoveryCode: await auth.renewRecoveryCode(user, bodyOf(req)['password']) };
  });

  app.get('/api/users', async (req) => ({ users: await users.list(await owner(req)) }));
  app.post('/api/users', strict, async (req, reply) => {
    const me = await owner(req);
    reply.code(201);
    return { user: await users.create(me, bodyOf(req)) };
  });
  app.patch('/api/users/:id', strict, async (req) => {
    const me = await owner(req);
    return { user: await users.update(me, idOf(req), bodyOf(req)) };
  });
  app.delete('/api/users/:id', async (req, reply) => {
    await users.remove(await owner(req), idOf(req));
    return noContent(reply);
  });

  app.post('/api/sync', async (req) => {
    const user = await ready(req);
    const { since, changes } = parseChanges(req.body);
    return { user, ...(await sync.sync(user, since, changes)) };
  });

  const purge = () => auth.purgeExpiredSessions().catch((err: Error) => app.log.warn(err.message));
  app.addHook('onReady', async () => void purge());

  return app;
}
