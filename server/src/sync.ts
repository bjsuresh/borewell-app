import { withVisit } from './amc.ts';
import type { User } from './auth.ts';
import {
  COLLECTIONS,
  isObject,
  OWNER_SETTINGS,
  problemWith,
  type RecordData,
  SETTINGS_ID,
  tidy,
} from './collections.ts';
import { type Db, inTransaction, type Pool } from './db.ts';
import { badRequest } from './errors.ts';
import { applyChange, type Change } from './merge.ts';
import { allowTechnician, technicianView } from './technician.ts';

export const MAX_CHANGES = 1000;
const PAGE = 2000;
const MAX_RECORD_BYTES = 256 * 1024;

export interface Row {
  c: string;
  id: string;
  /** null: deleted. */
  data: RecordData | null;
}

export interface SyncResult {
  /** Send this back as `since` next time. */
  rev: number;
  /** `rows` is everything this person may see; drop anything else. */
  reset: boolean;
  /** More rows are waiting: sync again at once. */
  more: boolean;
  rows: Row[];
  /** Two devices used the same number; these records got the next free one. */
  renumbered: { c: string; id: string; from: string; to: string }[];
  rejected: { c: string; id: string; reason: string }[];
}

/** A record while a sync request is being worked through. */
interface Working {
  data: RecordData | null;
  deleted: boolean;
  changed: boolean;
}

const keyOf = (c: string, id: string): string => `${c}/${id}`;

export function parseChanges(body: unknown): { since: number; changes: Change[] } {
  if (!isObject(body)) throw badRequest('The request is not valid');
  const since = Number(body['since'] ?? 0);
  if (!Number.isSafeInteger(since) || since < 0) throw badRequest('“since” is not valid');
  const list = body['changes'] ?? [];
  if (!Array.isArray(list)) throw badRequest('“changes” is not valid');
  if (list.length > MAX_CHANGES) throw badRequest(`Send at most ${MAX_CHANGES} changes at a time`);
  for (const ch of list as unknown[]) {
    const ok =
      isObject(ch) &&
      typeof ch['c'] === 'string' &&
      Object.hasOwn(COLLECTIONS, ch['c']) &&
      typeof ch['id'] === 'string' &&
      /^[\w-]{1,64}$/.test(ch['id']) &&
      (ch['op'] === 'put' || ch['op'] === 'del') &&
      (ch['set'] === undefined || isObject(ch['set'])) &&
      (ch['merge'] === undefined || isObject(ch['merge'])) &&
      (ch['push'] === undefined || isObject(ch['push'])) &&
      (ch['unset'] === undefined || (Array.isArray(ch['unset']) && ch['unset'].every((k) => typeof k === 'string'))) &&
      (ch['c'] !== 'settings' || ch['id'] === SETTINGS_ID);
    if (!ok) throw badRequest('One of the changes is not valid');
  }
  return { since, changes: list as Change[] };
}

export class SyncService {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  /** Applies a device's changes (all or nothing), then returns what it has not seen yet. */
  async sync(user: User, since: number, changes: Change[]): Promise<SyncResult> {
    const written = changes.length
      ? await inTransaction(this.pool, (db) => this.write(db, user, changes))
      : { renumbered: [], rejected: [] };
    const read =
      user.role === 'technician'
        ? await this.readTechnician(user, since, changes.length > 0)
        : await this.readAll(user, since, written.rejected);
    return { ...read, ...written };
  }

  /* ---------- Writing ---------- */

  private async write(db: Db, user: User, changes: Change[]): Promise<Pick<SyncResult, 'renumbered' | 'rejected'>> {
    // Holding the company row makes writes from its devices take turns, so `rev` has no gaps or races.
    const company = await db.query<{ rev: string }>('SELECT rev FROM companies WHERE id = $1 FOR UPDATE', [
      user.companyId,
    ]);
    let rev = Number(company.rows[0]!.rev);

    const work = await this.load(db, user.companyId, changes);
    const numbers = new NumberBook(db, user.companyId);
    const rejected: SyncResult['rejected'] = [];
    const renumbered: SyncResult['renumbered'] = [];

    for (const raw of changes) {
      const key = keyOf(raw.c, raw.id);
      const row = work.get(key) ?? { data: null, deleted: false, changed: false };
      const current = row.deleted ? null : row.data;
      const refuse = (reason: string) => rejected.push({ c: raw.c, id: raw.id, reason });

      let change = raw;
      if (user.role === 'technician') {
        const verdict = allowTechnician(user, raw, current);
        if ('reason' in verdict) {
          refuse(verdict.reason);
          continue;
        }
        change = verdict.change;
      } else if (user.role === 'office' && raw.c === 'settings') {
        if (raw.op === 'del') {
          refuse('Settings can’t be deleted');
          continue;
        }
        if (touchesOwnerSettings(raw, current)) {
          refuse('Only the owner can change company, bank and document details');
          continue;
        }
      }

      if (change.op === 'del') {
        if (change.c === 'settings') {
          refuse('Settings can’t be deleted');
        } else if (current) {
          numbers.release(change.c, current);
          work.set(key, { data: {}, deleted: true, changed: true });
        }
        continue;
      }

      // Someone deleted it while this device was editing it: the delete stands.
      if (!current && !change.create) {
        if (!row.deleted) refuse('This record no longer exists');
        continue;
      }

      const next = tidy(change.c, applyChange(current, change));
      next['id'] = change.id;
      // A job being created may be an import with a past of its own; leave that timeline alone.
      if (change.c === 'jobs' && !change.create) {
        next['history'] = signHistory(next['history'], current?.['history'], user.name);
      }
      const numberField = COLLECTIONS[change.c]!.numberField;
      // A repeated "create" (the first answer got lost) must not undo the number given then.
      if (numberField && current && change.create) next[numberField] = current[numberField];

      const problem = problemWith(change.c, next);
      if (problem) {
        refuse(`Not saved: ${problem}`);
        continue;
      }
      if (Buffer.byteLength(JSON.stringify(next)) > MAX_RECORD_BYTES) {
        refuse('Not saved: the record is too big');
        continue;
      }
      if (numberField) {
        const from = String(next[numberField]);
        const to = await numbers.claim(change.c, numberField, from, current);
        if (to !== from) {
          next[numberField] = to;
          renumbered.push({ c: change.c, id: change.id, from, to });
        }
      }
      work.set(key, { data: next, deleted: false, changed: true });

      if (user.role === 'technician' && next['stage'] === 'completed' && current?.['stage'] !== 'completed') {
        await this.logAmcVisit(db, user.companyId, work, next);
      }
    }

    for (const r of renumbered) renameInNotes(work, r);

    const changed = [...work].filter(([, w]) => w.changed);
    if (changed.length) {
      const split = changed.map(([key]) => key.split('/') as [string, string]);
      await db.query(
        `INSERT INTO records AS r (company_id, collection, id, data, rev, deleted, updated_by)
         SELECT $1, t.collection, t.id, t.data, t.rev, t.deleted, $2
         FROM unnest($3::text[], $4::text[], $5::jsonb[], $6::bigint[], $7::boolean[])
              AS t (collection, id, data, rev, deleted)
         ON CONFLICT (company_id, collection, id) DO UPDATE
           SET data = excluded.data, rev = excluded.rev, deleted = excluded.deleted,
               updated_by = excluded.updated_by, updated_at = now()`,
        [
          user.companyId,
          user.id,
          split.map(([c]) => c),
          split.map(([, id]) => id),
          changed.map(([, w]) => JSON.stringify(w.data)),
          changed.map(() => ++rev),
          changed.map(([, w]) => w.deleted),
        ],
      );
      const settings = work.get(keyOf('settings', SETTINGS_ID));
      const name = settings?.changed && isObject(settings.data?.['company']) ? settings.data['company']['name'] : null;
      await db.query('UPDATE companies SET rev = $2, name = COALESCE($3, name) WHERE id = $1', [
        user.companyId,
        rev,
        typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : null,
      ]);
    }
    return { renumbered, rejected };
  }

  private async load(db: Db, companyId: string, changes: Change[]): Promise<Map<string, Working>> {
    const { rows } = await db.query<{ c: string; id: string; data: RecordData; deleted: boolean }>(
      `SELECT r.collection AS c, r.id, r.data, r.deleted
       FROM records r JOIN (SELECT DISTINCT * FROM unnest($2::text[], $3::text[]) AS t (c, id)) t
         ON r.collection = t.c AND r.id = t.id
       WHERE r.company_id = $1`,
      [companyId, changes.map((c) => c.c), changes.map((c) => c.id)],
    );
    return new Map(rows.map((r) => [keyOf(r.c, r.id), { data: r.data, deleted: r.deleted, changed: false }]));
  }

  /** Completing a contract visit logs it on the AMC contract (the office app does this by itself). */
  private async logAmcVisit(db: Db, companyId: string, work: Map<string, Working>, job: RecordData): Promise<void> {
    const amcId = job['amcId'];
    if (typeof amcId !== 'string') return;
    const key = keyOf('amcContracts', amcId);
    let contract = work.get(key)?.data;
    if (!contract) {
      const { rows } = await db.query<{ data: RecordData }>(
        `SELECT data FROM records WHERE company_id = $1 AND collection = 'amcContracts' AND id = $2 AND NOT deleted`,
        [companyId, amcId],
      );
      contract = rows[0]?.data;
    }
    if (!contract) return;
    const date = String(job['completedOn'] ?? new Date().toISOString().slice(0, 10));
    const next = withVisit(contract, date, String(job['id']), String(job['jobNo']));
    if (next) work.set(key, { data: next, deleted: false, changed: true });
  }

  /* ---------- Reading ---------- */

  private async readAll(
    user: User,
    since: number,
    rejected: SyncResult['rejected'],
  ): Promise<Pick<SyncResult, 'rev' | 'reset' | 'more' | 'rows'>> {
    // One statement, so the company's rev and the rows come from the same moment.
    const read = async (from: number) => {
      const { rows } = await this.pool.query<{
        company_rev: string;
        c: string | null;
        id: string;
        rev: string;
        deleted: boolean;
        data: RecordData;
      }>(
        `SELECT c.rev AS company_rev, r.*
         FROM companies c LEFT JOIN LATERAL (
           SELECT collection AS c, id, rev, deleted, data FROM records
           WHERE company_id = c.id AND rev > $2 AND (NOT deleted OR $2 > 0) ORDER BY rev LIMIT $3
         ) r ON true
         WHERE c.id = $1 ORDER BY r.rev`,
        [user.companyId, from, PAGE],
      );
      const found = rows.filter((r) => r.c !== null);
      const more = found.length === PAGE;
      return {
        companyRev: Number(rows[0]!.company_rev),
        rev: more ? Number(found.at(-1)!.rev) : Number(rows[0]!.company_rev),
        more,
        rows: found.map((r): Row => ({ c: r.c!, id: r.id, data: r.deleted ? null : r.data })),
      };
    };

    let page = await read(since);
    // The device knows more than the server: the database was replaced. Start it over.
    const reset = since === 0 || since > page.companyRev;
    if (reset && since > 0) page = await read(0);

    // Give the device back what it had before each refused change.
    if (rejected.length) {
      const have = new Set(page.rows.map((r) => keyOf(r.c, r.id)));
      const { rows } = await this.pool.query<{ c: string; id: string; data: RecordData }>(
        `SELECT r.collection AS c, r.id, r.data FROM records r
         JOIN unnest($2::text[], $3::text[]) AS t (c, id) ON r.collection = t.c AND r.id = t.id
         WHERE r.company_id = $1 AND NOT r.deleted`,
        [user.companyId, rejected.map((r) => r.c), rejected.map((r) => r.id)],
      );
      const stored = new Map(rows.map((r) => [keyOf(r.c, r.id), r.data]));
      for (const r of rejected) {
        const key = keyOf(r.c, r.id);
        if (!have.has(key)) page.rows.push({ c: r.c, id: r.id, data: stored.get(key) ?? null });
      }
    }
    return { rev: page.rev, reset, more: page.more, rows: page.rows };
  }

  /**
   * A technician's list changes when jobs are given to someone else, which a "rows since"
   * answer can't express, so they get their whole (small) set whenever anything changed.
   */
  private async readTechnician(
    user: User,
    since: number,
    wrote: boolean,
  ): Promise<Pick<SyncResult, 'rev' | 'reset' | 'more' | 'rows'>> {
    const { rows } = await this.pool.query<{ company_rev: string; c: string | null; id: string; data: RecordData }>(
      `WITH co AS (SELECT id, rev FROM companies WHERE id = $1),
            live AS (SELECT r.collection AS c, r.id, r.data FROM records r, co
                     WHERE r.company_id = co.id AND NOT r.deleted AND (co.rev <> $3 OR $4)),
            mine AS (SELECT * FROM live WHERE c = 'jobs' AND data->>'technicianId' = $2)
       SELECT co.rev AS company_rev, x.* FROM co LEFT JOIN (
         SELECT * FROM mine
         UNION ALL SELECT * FROM live WHERE c = 'parties' AND id IN (SELECT data->>'customerId' FROM mine)
         UNION ALL SELECT * FROM live WHERE c = 'vehicles'
         UNION ALL SELECT * FROM live WHERE c = 'employees' AND id = $2
         UNION ALL SELECT * FROM live WHERE c = 'settings'
       ) x ON true`,
      [user.companyId, user.employeeId, since, wrote || since === 0],
    );
    const rev = Number(rows[0]!.company_rev);
    if (rev === since && !wrote && since > 0) return { rev, reset: false, more: false, rows: [] };
    return {
      rev,
      reset: true,
      more: false,
      rows: rows
        .filter((r) => r.c !== null)
        .map((r) => ({
          c: r.c!,
          id: r.id,
          data: technicianView[r.c as keyof typeof technicianView](r.data),
        })),
    };
  }
}

/** True when an office sign-in would alter an owner-only setting. Sending it unchanged is fine. */
function touchesOwnerSettings(change: Change, current: RecordData | null): boolean {
  const next = applyChange(current, change);
  return OWNER_SETTINGS.some((k) => canonical(next[k]) !== canonical(current?.[k]));
}

/** JSON with sorted keys: PostgreSQL does not keep the order the device used. */
function canonical(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    isObject(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );
}

/** Writes who did it on new timeline entries. The name always comes from the sign-in, never the device. */
function signHistory(next: unknown, before: unknown, name: string): unknown {
  if (!Array.isArray(next)) return next;
  const old = new Set(Array.isArray(before) ? before.map(canonical) : []);
  return next.map((e: unknown) => (isObject(e) && !old.has(canonical(e)) ? { ...e, by: name } : e));
}

/** Keeps document numbers unique within a company. */
class NumberBook {
  private readonly db: Db;
  private readonly companyId: string;
  private readonly used = new Map<string, Set<string>>();

  constructor(db: Db, companyId: string) {
    this.db = db;
    this.companyId = companyId;
  }

  /** `wanted` if no other record has it, else the next free number in the same series. */
  async claim(c: string, field: string, wanted: string, current: RecordData | null): Promise<string> {
    if (current?.[field] === wanted) return wanted;
    const used = await this.book(c, field);
    if (current) used.delete(String(current[field]));
    let number = wanted;
    if (used.has(wanted)) {
      const [, prefix = '', digits = ''] = /^(.*?)(\d*)$/s.exec(wanted)!;
      let n = Number(digits) || 0;
      for (const u of used) {
        if (u.startsWith(prefix) && /^\d+$/.test(u.slice(prefix.length)))
          n = Math.max(n, Number(u.slice(prefix.length)));
      }
      do number = prefix + String(++n).padStart(digits.length || 4, '0');
      while (used.has(number));
    }
    used.add(number);
    return number;
  }

  release(c: string, data: RecordData): void {
    const field = COLLECTIONS[c]!.numberField;
    if (field) this.used.get(c)?.delete(String(data[field]));
  }

  private async book(c: string, field: string): Promise<Set<string>> {
    let set = this.used.get(c);
    if (!set) {
      const { rows } = await this.db.query<{ n: string }>(
        `SELECT data->>$3 AS n FROM records WHERE company_id = $1 AND collection = $2 AND NOT deleted`,
        [this.companyId, c, field],
      );
      set = new Set(rows.map((r) => r.n));
      this.used.set(c, set);
    }
    return set;
  }
}

const NOTE_FIELDS = ['note', 'notes', 'description'] as const;
const LINK_FIELDS = ['refId', 'billId', 'jobId', 'amcId'] as const;

/** Notes such as "For BT-0042" sent along with a renumbered bill follow the new number. */
function renameInNotes(work: Map<string, Working>, r: { id: string; from: string; to: string }): void {
  for (const w of work.values()) {
    if (!w.changed || !w.data || !LINK_FIELDS.some((f) => w.data![f] === r.id)) continue;
    for (const f of NOTE_FIELDS) {
      const text = w.data[f];
      if (typeof text === 'string' && text.includes(r.from)) w.data[f] = text.replaceAll(r.from, r.to);
    }
  }
}
