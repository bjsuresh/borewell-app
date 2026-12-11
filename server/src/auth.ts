import { hashSecret, hashToken, newRecoveryCode, newToken, normaliseCode, verifySecret } from './crypto.ts';
import type { Db, Pool } from './db.ts';
import { inTransaction } from './db.ts';
import { ApiError, badRequest } from './errors.ts';

export type Role = 'owner' | 'office' | 'technician';
export const ROLES: readonly Role[] = ['owner', 'office', 'technician'];

export interface User {
  id: string;
  companyId: string;
  companyName: string;
  phone: string;
  name: string;
  role: Role;
  /** Technicians: their record in `employees`. */
  employeeId: string | null;
  mustChangePassword: boolean;
}

/** Digits only, without the 0 or +91 people put in front of an Indian mobile number. */
export function normalisePhone(input: unknown): string {
  let d = String(input ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length < 8 || d.length > 15) throw badRequest('Enter a valid mobile number', 'bad_phone');
  return d;
}

const COMMON = new Set(['password', 'password1', '12345678', '123456789', '1234567890', '11111111', '00000000']);

export function checkPassword(password: unknown, phone: string): string {
  const p = typeof password === 'string' ? password : '';
  if (p.length < 8) throw badRequest('Use a password of at least 8 characters', 'weak_password');
  if (p.length > 200) throw badRequest('That password is too long', 'weak_password');
  const low = p.toLowerCase();
  if (COMMON.has(low) || low.replace(/\D/g, '') === phone) {
    throw badRequest('That password is easy to guess. Choose another.', 'weak_password');
  }
  return p;
}

export function cleanName(v: unknown, label: string): string {
  const s = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (!s) throw badRequest(`Enter ${label}`);
  if (s.length > 120) throw badRequest(`${label} is too long`);
  return s;
}

const USER_COLUMNS = `u.id, u.company_id AS "companyId", c.name AS "companyName", u.phone, u.name, u.role,
  u.employee_id AS "employeeId", u.must_change_password AS "mustChangePassword"`;

/**
 * Slows down password guessing against one phone number, whichever address it comes from.
 * Kept in memory: the API runs as a single instance.
 */
export class AttemptLimiter {
  private readonly failures = new Map<string, number[]>();
  private readonly max: number;
  private readonly windowMs: number;

  constructor(max = 10, windowMs = 15 * 60_000) {
    this.max = max;
    this.windowMs = windowMs;
  }

  check(key: string, now = Date.now()): void {
    const recent = (this.failures.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length) this.failures.set(key, recent);
    else this.failures.delete(key);
    if (recent.length >= this.max) {
      throw new ApiError(429, 'too_many_attempts', 'Too many wrong attempts. Wait 15 minutes and try again.');
    }
  }

  fail(key: string, now = Date.now()): void {
    if (this.failures.size > 10_000) this.failures.clear();
    this.failures.set(key, [...(this.failures.get(key) ?? []), now]);
  }

  clear(key: string): void {
    this.failures.delete(key);
  }
}

export interface SignedIn {
  token: string;
  user: User;
}

export class AuthService {
  private readonly pool: Pool;
  private readonly sessionDays: number;
  private readonly attempts = new AttemptLimiter();

  constructor(pool: Pool, sessionDays: number) {
    this.pool = pool;
    this.sessionDays = sessionDays;
  }

  /** Creates the company and its owner. The recovery code is returned once and never stored in clear. */
  async signUp(input: {
    company: unknown;
    name: unknown;
    phone: unknown;
    password: unknown;
    device?: string;
  }): Promise<SignedIn & { recoveryCode: string }> {
    const company = cleanName(input.company, 'the business name');
    const name = cleanName(input.name, 'your name');
    const phone = normalisePhone(input.phone);
    const passwordHash = await hashSecret(checkPassword(input.password, phone));
    const recoveryCode = newRecoveryCode();
    const recoveryHash = await hashSecret(normaliseCode(recoveryCode));

    return inTransaction(this.pool, async (db) => {
      const c = await db.query<{ id: string }>('INSERT INTO companies (name) VALUES ($1) RETURNING id', [company]);
      const u = await db.query<{ id: string }>(
        `INSERT INTO users (company_id, phone, name, role, password_hash, recovery_hash)
         VALUES ($1, $2, $3, 'owner', $4, $5) ON CONFLICT (phone) DO NOTHING RETURNING id`,
        [c.rows[0]!.id, phone, name, passwordHash, recoveryHash],
      );
      const id = u.rows[0]?.id;
      if (!id) throw new ApiError(409, 'phone_taken', 'This mobile number already has an account. Sign in instead.');
      return { ...(await this.startSession(db, id, input.device)), recoveryCode };
    });
  }

  async signIn(phoneInput: unknown, password: unknown, device?: string): Promise<SignedIn> {
    const phone = normalisePhone(phoneInput);
    this.attempts.check(phone);
    const { rows } = await this.pool.query<{ id: string; password_hash: string; active: boolean }>(
      'SELECT id, password_hash, active FROM users WHERE phone = $1',
      [phone],
    );
    const row = rows[0];
    const ok = await verifySecret(typeof password === 'string' ? password.slice(0, 200) : '', row?.password_hash);
    if (!ok || !row) {
      this.attempts.fail(phone);
      throw new ApiError(401, 'bad_login', 'The mobile number or password is not right.');
    }
    if (!row.active) {
      throw new ApiError(403, 'inactive', 'This sign-in has been switched off. Ask the owner to turn it on.');
    }
    this.attempts.clear(phone);
    return this.startSession(this.pool, row.id, device);
  }

  /** Sets a new password with the recovery code, signs out every device and issues a new code. */
  async recover(
    phoneInput: unknown,
    code: unknown,
    password: unknown,
    device?: string,
  ): Promise<SignedIn & { recoveryCode: string }> {
    const phone = normalisePhone(phoneInput);
    this.attempts.check(`recover:${phone}`);
    const { rows } = await this.pool.query<{ id: string; recovery_hash: string | null }>(
      'SELECT id, recovery_hash FROM users WHERE phone = $1 AND active',
      [phone],
    );
    const row = rows[0];
    const ok = await verifySecret(normaliseCode(String(code ?? '').slice(0, 100)), row?.recovery_hash);
    if (!ok || !row) {
      this.attempts.fail(`recover:${phone}`);
      throw new ApiError(401, 'bad_recovery', 'The mobile number or recovery code is not right.');
    }
    const passwordHash = await hashSecret(checkPassword(password, phone));
    const recoveryCode = newRecoveryCode();
    const recoveryHash = await hashSecret(normaliseCode(recoveryCode));
    this.attempts.clear(`recover:${phone}`);
    this.attempts.clear(phone);
    return inTransaction(this.pool, async (db) => {
      await db.query(
        'UPDATE users SET password_hash = $2, recovery_hash = $3, must_change_password = false WHERE id = $1',
        [row.id, passwordHash, recoveryHash],
      );
      await db.query('DELETE FROM sessions WHERE user_id = $1', [row.id]);
      return { ...(await this.startSession(db, row.id, device)), recoveryCode };
    });
  }

  /** The signed-in user for a bearer token, or null. Using a session keeps it alive. */
  async authenticate(token: string): Promise<User | null> {
    if (!/^[\w-]{43}$/.test(token)) return null;
    const hash = hashToken(token);
    const { rows } = await this.pool.query<User & { stale: boolean }>(
      `SELECT ${USER_COLUMNS}, s.last_used_at < now() - interval '1 day' AS stale
       FROM sessions s JOIN users u ON u.id = s.user_id JOIN companies c ON c.id = u.company_id
       WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`,
      [hash],
    );
    const row = rows[0];
    if (!row) return null;
    const { stale, ...user } = row;
    if (stale) {
      await this.pool.query(
        'UPDATE sessions SET last_used_at = now(), expires_at = now() + make_interval(days => $2) WHERE token_hash = $1',
        [hash, this.sessionDays],
      );
    }
    return user;
  }

  async signOut(token: string): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  }

  /** Also signs out the person's other devices. */
  async changePassword(user: User, token: string, current: unknown, next: unknown): Promise<void> {
    await this.confirmPassword(user, current);
    const password = checkPassword(next, user.phone);
    if (password === current) throw badRequest('The new password is the same as the old one', 'same_password');
    const hash = await hashSecret(password);
    await inTransaction(this.pool, async (db) => {
      await db.query('UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1', [
        user.id,
        hash,
      ]);
      await db.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [user.id, hashToken(token)]);
    });
  }

  async renewRecoveryCode(user: User, password: unknown): Promise<string> {
    await this.confirmPassword(user, password);
    const code = newRecoveryCode();
    await this.pool.query('UPDATE users SET recovery_hash = $2 WHERE id = $1', [
      user.id,
      await hashSecret(normaliseCode(code)),
    ]);
    return code;
  }

  async purgeExpiredSessions(): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE expires_at < now()');
  }

  private async confirmPassword(user: User, password: unknown): Promise<void> {
    this.attempts.check(user.phone);
    const { rows } = await this.pool.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [
      user.id,
    ]);
    if (!(await verifySecret(typeof password === 'string' ? password.slice(0, 200) : '', rows[0]?.password_hash))) {
      this.attempts.fail(user.phone);
      throw new ApiError(403, 'bad_password', 'The current password is not right.');
    }
    this.attempts.clear(user.phone);
  }

  private async startSession(db: Db, userId: string, device?: string): Promise<SignedIn> {
    const token = newToken();
    await db.query(
      `INSERT INTO sessions (token_hash, user_id, device, expires_at)
       VALUES ($1, $2, $3, now() + make_interval(days => $4))`,
      [hashToken(token), userId, device?.slice(0, 200) ?? null, this.sessionDays],
    );
    await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [userId]);
    const { rows } = await db.query<User>(
      `SELECT ${USER_COLUMNS} FROM users u JOIN companies c ON c.id = u.company_id WHERE u.id = $1`,
      [userId],
    );
    return { token, user: rows[0]! };
  }
}
