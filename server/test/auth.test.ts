import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { AttemptLimiter, normalisePhone } from '../src/auth.ts';
import { poolConfig } from '../src/db.ts';
import { migrate } from '../src/migrate.ts';

import { Device, employee, type Harness, start } from './helpers.ts';

describe('accounts', () => {
  let h: Harness;
  before(async () => (h = await start()));
  after(() => h.stop());

  it('runs each migration once', async () => {
    assert.deepEqual(await migrate(h.pool), []);
  });

  it('signs up, signs in and signs out', async () => {
    const web = new Device(h.app);
    const res = await web.signUp({ phone: '+91 98490 12345' });
    assert.equal(res.status, 201);
    assert.equal(web.user.phone, '9849012345');
    assert.equal(web.user.role, 'owner');
    assert.match(String(res.body['recoveryCode']), /^[2-9A-Z]{4}(-[2-9A-Z]{4}){3}$/);

    const phone = new Device(h.app);
    assert.equal((await phone.signIn('098490 12345', 'deep-bore-600')).status, 200);
    assert.equal((await phone.call('GET', '/api/me')).status, 200);
    assert.equal((await phone.call('POST', '/api/auth/logout')).status, 204);
    assert.equal((await phone.call('GET', '/api/me')).status, 401);
    assert.equal((await web.call('GET', '/api/me')).status, 200);
  });

  it('keeps passwords, recovery codes and tokens unreadable in the database', async () => {
    const { rows } = await h.pool.query<{ t: string }>(
      `SELECT string_agg(u::text, ' ') || (SELECT string_agg(s::text, ' ') FROM sessions s) AS t FROM users u`,
    );
    assert.doesNotMatch(rows[0]!.t, /deep-bore-600/);
    assert.match(rows[0]!.t, /scrypt\$32768\$8\$1\$/);
  });

  it('refuses a second account on the same number, weak passwords and wrong sign-ins', async () => {
    const d = new Device(h.app);
    assert.equal((await d.signUp()).status, 409);
    assert.equal((await d.signUp({ phone: '9000000002', password: 'short' })).body['error'], 'weak_password');
    assert.equal((await d.signUp({ phone: '9000000002', password: '9000000002' })).body['error'], 'weak_password');
    assert.equal((await d.signIn('9849012345', 'nope-nope-nope')).status, 401);
    assert.equal((await d.signIn('9111111111', 'nope-nope-nope')).body['error'], 'bad_login');
    const { rows } = await h.pool.query('SELECT count(*)::int AS n FROM companies');
    assert.equal(rows[0].n, 1, 'a refused sign-up leaves no company behind');
  });

  it('needs a token for everything else', async () => {
    const d = new Device(h.app);
    for (const [m, u] of [
      ['GET', '/api/me'],
      ['GET', '/api/users'],
      ['POST', '/api/sync'],
      ['POST', '/api/users'],
    ] as const) {
      assert.equal((await d.call(m, u, m === 'POST' ? {} : undefined)).status, 401, u);
    }
    d.token = 'x'.repeat(43);
    assert.equal((await d.call('GET', '/api/me')).status, 401);
  });

  it('recovers with the code, which works once', async () => {
    const d = new Device(h.app);
    const { body } = await d.signUp({ phone: '9000000003' });
    const code = String(body['recoveryCode']).toLowerCase().replaceAll('-', ' ');
    const other = new Device(h.app);
    const ok = await other.call('POST', '/api/auth/recover', { phone: '9000000003', code, password: 'new-password-1' });
    assert.equal(ok.status, 200);
    assert.notEqual(ok.body['recoveryCode'], body['recoveryCode']);
    assert.equal((await d.call('GET', '/api/me')).status, 401, 'other devices are signed out');
    assert.equal((await other.signIn('9000000003', 'new-password-1')).status, 200);
    const again = await other.call('POST', '/api/auth/recover', { phone: '9000000003', code, password: 'again-again' });
    assert.equal(again.status, 401);
  });

  it('changes a password and signs out other devices', async () => {
    const a = new Device(h.app);
    await a.signUp({ phone: '9000000004' });
    const b = new Device(h.app);
    await b.signIn('9000000004', 'deep-bore-600');
    const wrong = await a.call('POST', '/api/me/password', { current: 'nope', next: 'another-one-1' });
    assert.equal(wrong.status, 403);
    const ok = await a.call('POST', '/api/me/password', { current: 'deep-bore-600', next: 'another-one-1' });
    assert.equal(ok.status, 204);
    assert.equal((await a.call('GET', '/api/me')).status, 200);
    assert.equal((await b.call('GET', '/api/me')).status, 401);
  });

  it('lets the owner manage staff sign-ins', async () => {
    const owner = new Device(h.app);
    await owner.signUp({ phone: '9000000005' });
    await owner.sync([employee('e1')]);

    const bad = await owner.call('POST', '/api/users', {
      name: 'Ravi',
      phone: '9000000006',
      role: 'technician',
      password: 'first-pass-1',
    });
    assert.equal(bad.status, 400, 'a technician needs a staff record');
    const asOwner = await owner.call('POST', '/api/users', {
      name: 'Ravi',
      phone: '9000000006',
      role: 'owner',
      password: 'first-pass-1',
    });
    assert.equal(asOwner.status, 400);
    const made = await owner.call<{ user: { id: string } }>('POST', '/api/users', {
      name: 'Ravi',
      phone: '9000000006',
      role: 'technician',
      employeeId: 'e1',
      password: 'first-pass-1',
    });
    assert.equal(made.status, 201);

    const tech = new Device(h.app);
    await tech.signIn('9000000006', 'first-pass-1');
    assert.equal(tech.user.mustChangePassword, true);
    assert.equal((await tech.call('POST', '/api/sync', { since: 0 })).body['error'], 'must_change_password');
    await tech.call('POST', '/api/me/password', { current: 'first-pass-1', next: 'my-own-pass-1' });
    assert.equal((await tech.call('POST', '/api/sync', { since: 0 })).status, 200);
    assert.equal((await tech.call('GET', '/api/users')).status, 403);

    const url = `/api/users/${made.body.user.id}`;
    assert.equal((await owner.call('PATCH', url, { active: false })).status, 200);
    assert.equal((await tech.call('GET', '/api/me')).status, 401);
    assert.equal((await tech.signIn('9000000006', 'my-own-pass-1')).body['error'], 'inactive');

    const self = await owner.call('PATCH', `/api/users/${owner.user.id}`, { active: false });
    assert.equal(self.status, 400);
    assert.equal((await owner.call('DELETE', `/api/users/${owner.user.id}`)).status, 400);

    const stranger = new Device(h.app);
    await stranger.signUp({ phone: '9000000007' });
    assert.equal((await stranger.call('PATCH', url, { active: true })).status, 404);
    assert.equal((await stranger.call('DELETE', url)).status, 404);
    assert.equal((await owner.call('DELETE', url)).status, 204);
  });
});

describe('protection', () => {
  it('asks for the sign-up code when one is set', async () => {
    const h = await start({ signupCode: 'rig-only' });
    try {
      const d = new Device(h.app);
      assert.equal((await d.call('GET', '/api/health')).body['signupCodeRequired'], true);
      assert.equal((await d.signUp()).body['error'], 'bad_signup_code');
      assert.equal((await d.signUp({ signupCode: 'rig-only' })).status, 201);
    } finally {
      await h.stop();
    }
  });

  it('limits requests and allows only known web origins', async () => {
    const h = await start({ rateLimit: 20 });
    try {
      const d = new Device(h.app);
      const codes = [];
      for (let i = 0; i < 4; i++) codes.push((await d.signIn('9111111111', 'nope-nope-nope')).status);
      assert.deepEqual(codes, [401, 401, 429, 429]);

      const origin = async (o: string) =>
        (await h.app.inject({ method: 'GET', url: '/api/health', headers: { origin: o } })).headers[
          'access-control-allow-origin'
        ];
      assert.equal(await origin('https://web.test'), 'https://web.test');
      assert.equal(await origin('https://localhost'), 'https://localhost');
      assert.equal(await origin('https://evil.test'), undefined);
    } finally {
      await h.stop();
    }
  });

  it('blocks a number after ten wrong passwords, then lets it try again', () => {
    const limiter = new AttemptLimiter();
    for (let i = 0; i < 10; i++) {
      limiter.check('p', i);
      limiter.fail('p', i);
    }
    assert.throws(() => limiter.check('p', 100), /Wait 15 minutes/);
    limiter.check('q', 100);
    limiter.check('p', 16 * 60_000);
  });

  it('reads Indian numbers however they are typed', () => {
    for (const s of ['9849012345', '09849012345', '+91 98490-12345', '919849012345']) {
      assert.equal(normalisePhone(s), '9849012345');
    }
    assert.throws(() => normalisePhone('12'));
  });

  it('always verifies the certificate of a hosted database', () => {
    const neon = poolConfig(
      'postgresql://u:p@ep-x.ap-southeast-1.aws.neon.tech/db?sslmode=disable&channel_binding=require',
    );
    assert.deepEqual(neon.ssl, { rejectUnauthorized: true });
    assert.doesNotMatch(neon.connectionString!, /sslmode|channel_binding/);
    assert.equal(poolConfig('postgresql://localhost:5432/x').ssl, false);
  });
});
