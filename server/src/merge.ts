import { COLLECTIONS, isObject, type RecordData } from './collections.ts';

/** One record changed on a device, as the difference from what the server last sent it. */
export interface Change {
  /** Collection. */
  c: string;
  id: string;
  op: 'put' | 'del';
  /** The device made this record (or is restoring it). */
  create?: boolean;
  set?: RecordData;
  unset?: string[];
  /** New items for append-only lists. */
  push?: Record<string, unknown[]>;
  /** Changed keys of merged objects; null removes the key. */
  merge?: Record<string, RecordData>;
}

/** The server adds `by` to timeline entries, so leave it out when looking for repeats. */
function itemKey(item: unknown): string {
  if (!isObject(item)) return JSON.stringify(item);
  const { by: _by, ...rest } = item;
  return JSON.stringify(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** `base` plus the items it lacks, in order of `sortBy`. Sending the same item twice adds it once. */
export function appendItems(base: unknown, items: unknown[], sortBy: string): unknown[] {
  const out = Array.isArray(base) ? [...base] : [];
  const seen = new Set(out.map(itemKey));
  for (const item of items) {
    const key = itemKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  const at = (x: unknown) => (isObject(x) ? String(x[sortBy] ?? '') : '');
  return out.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
}

/**
 * Puts a device's change on top of the record as it is now. Fields the device did not
 * touch keep whatever another device wrote meanwhile; on the same field the last one wins.
 */
export function applyChange(current: RecordData | null, change: Change): RecordData {
  const spec = COLLECTIONS[change.c]!;
  const next: RecordData = { ...current };

  for (const [k, v] of Object.entries(change.set ?? {})) {
    // Both devices made the record (say, today's attendance): keep both sides.
    if (current && change.create && spec.maps?.includes(k) && isObject(v)) next[k] = { ...asObject(current[k]), ...v };
    else if (current && change.create && spec.lists?.[k] && Array.isArray(v))
      next[k] = appendItems(current[k], v, spec.lists[k]);
    else next[k] = v;
  }
  for (const k of change.unset ?? []) delete next[k];
  for (const [k, items] of Object.entries(change.push ?? {})) {
    const sortBy = spec.lists?.[k];
    if (sortBy && Array.isArray(items)) next[k] = appendItems(next[k], items, sortBy);
  }
  for (const [k, patch] of Object.entries(change.merge ?? {})) {
    if (!spec.maps?.includes(k) || !isObject(patch)) continue;
    const merged = { ...asObject(next[k]) };
    for (const [key, v] of Object.entries(patch)) {
      if (v === null) delete merged[key];
      else merged[key] = v;
    }
    next[k] = merged;
  }
  return next;
}

const asObject = (v: unknown): RecordData => (isObject(v) ? v : {});
