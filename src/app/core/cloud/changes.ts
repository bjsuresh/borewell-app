/**
 * Working out what changed on this device, and putting changes on top of records.
 * `server/src/merge.ts` applies the same rules on the other side.
 */

export type Rec = Record<string, unknown>;

/** One changed record, as the difference from what the server last sent. */
export interface Change {
  /** Collection. */
  c: string;
  id: string;
  op: 'put' | 'del';
  create?: boolean;
  set?: Rec;
  unset?: string[];
  push?: Record<string, unknown[]>;
  merge?: Record<string, Rec>;
}

export interface SyncReply {
  rev: number;
  /** `rows` is everything this person may see; drop anything else. */
  reset: boolean;
  more: boolean;
  rows: { c: string; id: string; data: Rec | null }[];
  renumbered: { c: string; id: string; from: string; to: string }[];
  rejected: { c: string; id: string; reason: string }[];
}

/** Append-only lists and the field they are ordered by. */
const LISTS: Record<string, Record<string, string>> = {
  jobs: { history: 'at' },
  amcContracts: { visits: 'date' },
};

/** Objects that are merged key by key. */
const MAPS: Record<string, readonly string[]> = {
  attendance: ['marks'],
  settings: ['company', 'docPrefixes', 'docCounters'],
};

/** Kept on each device and never sent. */
const LOCAL_ONLY: Record<string, readonly string[]> = { settings: ['theme'] };

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Same value, whatever the key order; a key holding undefined counts as missing. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isRec(a) || !isRec(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
}

const withoutBy = (item: unknown): unknown => (isRec(item) ? { ...item, by: undefined } : item);

function appendItems(base: unknown, items: unknown[], sortBy: string): unknown[] {
  const out = Array.isArray(base) ? [...base] : [];
  for (const item of items) if (!out.some((x) => same(withoutBy(x), withoutBy(item)))) out.push(item);
  const at = (x: unknown) => (isRec(x) ? String(x[sortBy] ?? '') : '');
  return out.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
}

/** What to send so the server's `base` becomes `current`; null when there is nothing to send. */
export function buildChange(c: string, id: string, base: Rec | null, current: Rec | null): Change | null {
  if (!current) return base ? { c, id, op: 'del' } : null;
  const skip = new Set(['id', ...(LOCAL_ONLY[c] ?? [])]);
  if (!base) {
    const set = Object.fromEntries(Object.entries(current).filter(([k, v]) => !skip.has(k) && v !== undefined));
    return { c, id, op: 'put', create: true, set };
  }

  const set: Rec = {};
  const unset: string[] = [];
  const push: Record<string, unknown[]> = {};
  const merge: Record<string, Rec> = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(current)])) {
    const was = base[k];
    const now = current[k];
    if (skip.has(k) || same(was, now)) continue;
    if (now === undefined) {
      unset.push(k);
    } else if (
      LISTS[c]?.[k] &&
      Array.isArray(was) &&
      Array.isArray(now) &&
      was.every((x) => now.some((y) => same(x, y)))
    ) {
      push[k] = now.filter((x) => !was.some((y) => same(x, y)));
    } else if (MAPS[c]?.includes(k) && isRec(was) && isRec(now)) {
      const keys = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((x) => !same(was[x], now[x]));
      merge[k] = Object.fromEntries(keys.map((x) => [x, now[x] ?? null]));
    } else {
      set[k] = now;
    }
  }
  // Saved without changing anything: only the time stamp moved.
  const touched = Object.keys(set).filter((k) => k !== 'updatedAt').length + unset.length;
  if (!touched && !Object.keys(push).length && !Object.keys(merge).length) return null;
  return {
    c,
    id,
    op: 'put',
    ...(Object.keys(set).length ? { set } : {}),
    ...(unset.length ? { unset } : {}),
    ...(Object.keys(push).length ? { push } : {}),
    ...(Object.keys(merge).length ? { merge } : {}),
  };
}

/** `current` with the change put on top. */
export function applyChange(current: Rec, change: Change): Rec {
  const next: Rec = { ...current };
  for (const [k, v] of Object.entries(change.set ?? {})) {
    if (change.create && MAPS[change.c]?.includes(k) && isRec(v)) next[k] = { ...(next[k] as Rec), ...v };
    else next[k] = v;
  }
  for (const k of change.unset ?? []) delete next[k];
  for (const [k, items] of Object.entries(change.push ?? {})) next[k] = appendItems(next[k], items, LISTS[change.c][k]);
  for (const [k, patch] of Object.entries(change.merge ?? {})) {
    const merged = { ...(next[k] as Rec) };
    for (const [key, v] of Object.entries(patch)) {
      if (v === null) delete merged[key];
      else merged[key] = v;
    }
    next[k] = merged;
  }
  return next;
}
