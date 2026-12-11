import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { inTransaction, type Pool } from './db.ts';

const DIR = join(import.meta.dirname, '..', 'migrations');
/** Any fixed number: stops two instances from migrating at the same time. */
const LOCK = 7_402_026;

/** Runs the SQL files in `migrations/` that this database has not had yet, in name order. */
export async function migrate(pool: Pool): Promise<string[]> {
  const files = (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort();
  return inTransaction(pool, async (db) => {
    // Transaction-level, so it also works through a pooled (PgBouncer) connection string.
    await db.query('SELECT pg_advisory_xact_lock($1)', [LOCK]);
    await db.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, run_at timestamptz NOT NULL DEFAULT now())',
    );
    const done = new Set(
      (await db.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name),
    );
    const todo = files.filter((f) => !done.has(f));
    for (const name of todo) {
      await db.query(await readFile(join(DIR, name), 'utf8'));
      await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    }
    return todo;
  });
}
