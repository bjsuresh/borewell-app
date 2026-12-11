import pg from 'pg';

export type Pool = pg.Pool;
/** A pool or a client inside a transaction. */
export type Db = Pick<pg.PoolClient, 'query'>;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '']);

/**
 * Hosted databases are always reached over TLS with a verified certificate, whatever
 * `sslmode` the pasted string carries. Only a database on this machine may skip it.
 */
export function poolConfig(databaseUrl: string): pg.PoolConfig {
  const url = new URL(databaseUrl);
  // A unix-socket string carries its path in ?host=/…
  const socket = url.searchParams.get('host')?.startsWith('/') ?? false;
  const local = socket || LOCAL_HOSTS.has(url.hostname);
  for (const p of ['sslmode', 'channel_binding', 'sslrootcert', 'uselibpqcompat']) url.searchParams.delete(p);
  return {
    connectionString: url.toString(),
    ssl: local ? false : { rejectUnauthorized: true },
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 20_000,
  };
}

export function createPool(databaseUrl: string): Pool {
  const pool = new pg.Pool(poolConfig(databaseUrl));
  // A sleeping database drops idle connections; the pool opens a new one when needed.
  pool.on('error', (err) => console.warn(`Database connection closed: ${err.message}`));
  return pool;
}

export async function inTransaction<T>(pool: Pool, work: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch((e: Error) => (broken = e));
    throw err;
  } finally {
    client.release(broken);
  }
}
