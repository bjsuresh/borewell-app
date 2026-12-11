import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';

/*
 * scrypt with 32 MB per hash: the most a 512 MB / shared-CPU instance can carry without
 * making sign-in take seconds. The cost is stored with each hash, so it can be raised later.
 */
const COST = { N: 2 ** 15, r: 8, p: 1 };
const KEY_BYTES = 32;

function derive(secret: string, salt: Buffer, cost: { N: number; r: number; p: number }): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(secret.normalize('NFKC'), salt, KEY_BYTES, { ...cost, maxmem: 256 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(secret, salt, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

// Checked when the phone number is unknown, so a miss takes as long as a wrong password.
const DUMMY = hashSecret(randomBytes(16).toString('hex'));

export async function verifySecret(secret: string, stored: string | null | undefined): Promise<boolean> {
  const [kind, N, r, p, salt, key] = (stored ?? (await DUMMY)).split('$');
  if (kind !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64url');
  const got = await derive(secret, Buffer.from(salt, 'base64url'), { N: Number(N), r: Number(r), p: Number(p) });
  return timingSafeEqual(expected, got) && stored != null;
}

export const newToken = (): string => randomBytes(32).toString('base64url');
export const hashToken = (token: string): Buffer => createHash('sha256').update(token).digest();

/** No 0/O, 1/I/L: these get written on paper. */
const CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** e.g. K7QF-2MXA-9PTD-HW4E (about 79 bits). */
export function newRecoveryCode(): string {
  const chars = Array.from({ length: 16 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

/** Accepts the code typed in any case, with or without the dashes. */
export const normaliseCode = (s: string): string => s.toUpperCase().replace(/[^0-9A-Z]/g, '');

export function sameText(a: string, b: string): boolean {
  return timingSafeEqual(hashToken(a), hashToken(b));
}
