import { computed, signal, type Signal } from '@angular/core';

import type { BaseEntity, ID, NewEntity } from '../models';
import { newId } from '../utils';

import type { StorageAdapter } from './storage.adapter';

/**
 * A persisted, signal-backed list of records. Reads are synchronous signals, so
 * templates and `computed()` stay in step with every write automatically.
 */
export class Collection<T extends BaseEntity> {
  private readonly state = signal<T[]>([]);

  /** All records, newest first by creation. */
  readonly all: Signal<T[]> = this.state.asReadonly();
  readonly byId: Signal<Map<ID, T>> = computed(() => new Map(this.state().map((r) => [r.id, r])));

  constructor(
    readonly key: string,
    private readonly storage: StorageAdapter,
    /** Told about every local write, so it can be sent to the server. */
    private readonly changed?: (key: string, before: readonly T[], after: readonly T[]) => void,
  ) {
    this.reload();
  }

  /** Read the saved records again (another tab of the app wrote them). */
  reload(): void {
    this.state.set(this.storage.read<T[]>(this.key) ?? []);
  }

  /** Take over records from the server: kept newest first, and not reported as a local change. */
  applyRemote(rows: T[]): void {
    this.store([...rows].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')));
  }

  get(id: ID | null | undefined): T | undefined {
    return id ? this.byId().get(id) : undefined;
  }

  add(data: NewEntity<T>, id: ID = newId()): T {
    const now = new Date().toISOString();
    const record = { ...data, id, createdAt: now, updatedAt: now } as T;
    this.commit([record, ...this.state()]);
    return record;
  }

  update(id: ID, patch: Partial<NewEntity<T>>): T {
    const current = this.get(id);
    if (!current) throw new Error(`${this.key}: no record ${id}`);
    const next = { ...current, ...patch, id, updatedAt: new Date().toISOString() } as T;
    this.commit(this.state().map((r) => (r.id === id ? next : r)));
    return next;
  }

  /** Create with a known id, or replace it if it exists (used for per-day attendance). */
  upsert(id: ID, data: NewEntity<T>): T {
    return this.get(id) ? this.update(id, data) : this.add(data, id);
  }

  remove(id: ID): void {
    this.commit(this.state().filter((r) => r.id !== id));
  }

  removeWhere(pred: (r: T) => boolean): void {
    this.commit(this.state().filter((r) => !pred(r)));
  }

  replaceAll(rows: T[]): void {
    this.commit(rows);
  }

  private commit(rows: T[]): void {
    const before = this.state();
    this.store(rows);
    this.changed?.(this.key, before, rows);
  }

  private store(rows: T[]): void {
    this.state.set(rows);
    this.storage.write(this.key, rows);
  }
}
