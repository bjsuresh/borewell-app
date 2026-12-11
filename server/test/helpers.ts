import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import pg from 'pg';

import { buildApp } from '../src/app.ts';
import type { User } from '../src/auth.ts';
import type { Config } from '../src/config.ts';
import { createPool, type Pool } from '../src/db.ts';
import type { Change } from '../src/merge.ts';
import { migrate } from '../src/migrate.ts';
import type { Row, SyncResult } from '../src/sync.ts';

/** A PostgreSQL server the tests may create and drop databases on. */
const ADMIN_URL = process.env['TEST_DATABASE_URL'];
if (!ADMIN_URL) throw new Error('Set TEST_DATABASE_URL to a PostgreSQL server used only for tests (see README)');

export interface Harness {
  app: FastifyInstance;
  pool: Pool;
  stop(): Promise<void>;
}

export async function start(config: Partial<Config> = {}): Promise<Harness> {
  const name = `bt_test_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(ADMIN_URL!);
  url.pathname = `/${name}`;
  const pool = createPool(url.toString());
  await migrate(pool);
  const app = await buildApp(
    {
      databaseUrl: url.toString(),
      port: 0,
      corsOrigins: ['https://web.test'],
      signupCode: '',
      sessionDays: 90,
      rateLimit: 100_000,
      logger: false,
      ...config,
    },
    pool,
  );
  return {
    app,
    pool,
    async stop() {
      await app.close();
      await pool.end();
      await admin.query(`DROP DATABASE ${name}`);
      await admin.end();
    },
  };
}

export interface Reply<T = Record<string, unknown>> {
  status: number;
  body: T;
}

/** A phone or browser signed in (or not) to the API. */
export class Device {
  private readonly app: FastifyInstance;
  token = '';
  since = 0;
  user!: User;

  constructor(app: FastifyInstance) {
    this.app = app;
  }

  async call<T = Record<string, unknown>>(method: string, url: string, payload?: object): Promise<Reply<T>> {
    const res = await this.app.inject({
      method: method as 'GET',
      url,
      payload,
      headers: this.token ? { authorization: `Bearer ${this.token}` } : {},
    });
    return { status: res.statusCode, body: (res.body ? JSON.parse(res.body) : {}) as T };
  }

  async signUp(over: object = {}): Promise<Reply> {
    const res = await this.call('POST', '/api/auth/signup', {
      company: 'Sri Sai Borewells',
      name: 'Owner One',
      phone: '9849012345',
      password: 'deep-bore-600',
      ...over,
    });
    this.take(res);
    return res;
  }

  async signIn(phone: string, password: string): Promise<Reply> {
    const res = await this.call('POST', '/api/auth/login', { phone, password });
    this.take(res);
    return res;
  }

  async sync(changes: Change[] = [], since = this.since): Promise<SyncResult & { user: User }> {
    const res = await this.call<SyncResult & { user: User }>('POST', '/api/sync', { since, changes });
    if (res.status !== 200) throw new Error(`sync ${res.status}: ${JSON.stringify(res.body)}`);
    this.since = res.body.rev;
    return res.body;
  }

  private take(res: Reply): void {
    if (typeof res.body['token'] === 'string') {
      this.token = res.body['token'];
      this.user = res.body['user'] as User;
    }
  }
}

const stamp = { createdAt: '2026-12-11T05:00:00.000Z', updatedAt: '2026-12-11T05:00:00.000Z' };
const make =
  (c: string, defaults: object) =>
  (id: string, data: object = {}): Change => ({
    c,
    id,
    op: 'put',
    create: true,
    set: { ...defaults, ...stamp, ...data },
  });

export const party = make('parties', { name: 'Customer', kind: 'customer', openingBalance: 500, phone: '9000000001' });
export const employee = make('employees', {
  name: 'Ravi',
  role: 'technician',
  payType: 'monthly',
  rate: 18000,
  active: true,
});
export const bill = make('bills', { billNo: 'BT-0001', date: '2026-12-11', customerId: 'p1', total: 45000 });
export const job = make('jobs', {
  jobNo: 'JOB/26-27/0001',
  customerId: 'p1',
  serviceType: 'drilling',
  stage: 'scheduled',
  place: 'Madanapalle',
  estimate: 60000,
  notes: 'Gate code 4411',
  drilling: [],
  history: [{ at: '2026-12-11T05:00:00.000Z', kind: 'created', text: 'Job created' }],
});
export const settings = make('settings', {
  company: { name: 'Sri Sai Borewells', owner: 'Owner One', phone: '98490 12345', upiId: 'sai@okaxis' },
  stepRates: [{ from: 0, to: 300, rate: 90 }],
  docPrefixes: { job: 'JOB' },
  docCounters: { 'job:26-27': 1 },
  nextBillNo: 2,
});

export const put = (c: string, id: string, rest: Partial<Change>): Change => ({ c, id, op: 'put', ...rest });
export const del = (c: string, id: string): Change => ({ c, id, op: 'del' });
export const rowOf = (res: SyncResult, c: string, id: string): Row | undefined =>
  res.rows.find((r) => r.c === c && r.id === id);
