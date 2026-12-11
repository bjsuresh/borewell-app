import { signal } from '@angular/core';

import type { StorageAdapter } from '../data/storage.adapter';

import { applyChange, buildChange, type Change, type Rec, type SyncReply } from './changes';

const DIRTY_KEY = 'sync.dirty';

const keyOf = (c: string, id: string): string => `${c}/${id}`;
const split = (key: string): [string, string] => {
  const i = key.indexOf('/');
  return [key.slice(0, i), key.slice(i + 1)];
};

/** A collection as the tracker sees it. */
export interface Rows {
  get(id: string): Rec | undefined;
  all(): Rec[];
  /** Replace the rows without reporting it back as a local change. */
  applyRemote(rows: Rec[]): void;
}

/** What was sent, to compare with when the answer comes. */
export interface Outgoing {
  changes: Change[];
  sent: Map<string, Rec | undefined>;
  /** More is waiting than fits in one request. */
  more: boolean;
}

/**
 * Remembers which records changed on this device since the server last confirmed them,
 * together with how the server had them. The difference is worked out when it is sent,
 * so ten edits to one bill go up as one change. Survives closing the app.
 */
export class ChangeTracker {
  /** Key → the record as the server has it; null when the server has none. */
  private dirty: Map<string, Rec | null>;
  private readonly count = signal(0);

  /** Records waiting to go up. */
  readonly pending = this.count.asReadonly();

  constructor(
    private readonly storage: StorageAdapter,
    private readonly rows: (collection: string) => Rows | undefined,
  ) {
    this.dirty = new Map();
    this.reload();
  }

  /** Read the list again: another tab of the app changed it. */
  reload(): void {
    this.dirty = new Map(Object.entries(this.storage.read<Record<string, Rec | null>>(DIRTY_KEY) ?? {}));
    this.count.set(this.dirty.size);
  }

  /** Called after every local write with the collection before and after it. */
  track(c: string, before: readonly Rec[], after: readonly Rec[]): void {
    const was = new Map(before.map((r) => [r['id'] as string, r]));
    for (const r of after) {
      const id = r['id'] as string;
      const old = was.get(id);
      was.delete(id);
      if (old !== r) this.mark(c, id, old ?? null, r);
    }
    for (const [id, old] of was) this.mark(c, id, old, null);
    this.save();
  }

  private mark(c: string, id: string, base: Rec | null, now: Rec | null): void {
    const key = keyOf(c, id);
    if (!this.dirty.has(key) && buildChange(c, id, base, now)) this.dirty.set(key, base);
  }

  outgoing(limit: number): Outgoing {
    const out: Outgoing = { changes: [], sent: new Map(), more: false };
    for (const [key, base] of this.dirty) {
      if (out.changes.length >= limit) {
        out.more = true;
        break;
      }
      const [c, id] = split(key);
      const now = this.rows(c)?.get(id);
      const change = buildChange(c, id, base, now ?? null);
      // Changed and changed back again: nothing to send.
      if (!change) this.dirty.delete(key);
      else {
        out.changes.push(change);
        out.sent.set(key, now);
      }
    }
    this.save();
    return out;
  }

  /**
   * Takes in the server's answer. Edits made while the request was on its way are kept
   * and put on top of what came back.
   */
  accept(reply: SyncReply, sent: Map<string, Rec | undefined>): void {
    for (const [key, row] of sent) {
      const [c, id] = split(key);
      if (this.rows(c)?.get(id) === row) this.dirty.delete(key);
      else this.dirty.set(key, row ?? null);
    }

    const byCollection = new Map<string, SyncReply['rows']>();
    for (const r of reply.rows) {
      const list = byCollection.get(r.c);
      if (list) list.push(r);
      else byCollection.set(r.c, [r]);
    }
    this.applyAll(byCollection, reply.reset);
    this.save();
  }

  /** Collections to visit on a reset even when the server sent nothing for them. */
  collections: readonly string[] = [];

  private applyAll(incoming: Map<string, SyncReply['rows']>, reset: boolean): void {
    for (const c of new Set([...incoming.keys(), ...(reset ? this.collections : [])])) {
      const target = this.rows(c);
      if (!target) continue;
      const next = new Map<string, Rec>();
      for (const r of target.all()) {
        const id = r['id'] as string;
        if (!reset || this.dirty.has(keyOf(c, id))) next.set(id, r);
      }
      for (const { id, data } of incoming.get(c) ?? []) {
        const key = keyOf(c, id);
        const local = this.dirty.has(key)
          ? buildChange(c, id, this.dirty.get(key) ?? null, next.get(id) ?? null)
          : null;
        if (!local) this.dirty.delete(key);

        if (local?.op === 'del') {
          // Deleted here, changed elsewhere: our delete still has to go up.
          if (data) this.dirty.set(key, data);
          else this.dirty.delete(key);
        } else if (!data) {
          if (local?.create) continue;
          this.dirty.delete(key);
          next.delete(id);
        } else if (local) {
          this.dirty.set(key, data);
          next.set(id, { ...applyChange(data, local), id });
        } else {
          next.set(id, { ...data, id });
        }
      }
      target.applyRemote([...next.values()]);
    }
  }

  private save(): void {
    if (this.dirty.size) this.storage.write(DIRTY_KEY, Object.fromEntries(this.dirty));
    else this.storage.remove(DIRTY_KEY);
    this.count.set(this.dirty.size);
  }
}
