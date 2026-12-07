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
  ) {
    this.state.set(storage.read<T[]>(key) ?? []);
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
    this.state.set(rows);
    this.storage.write(this.key, rows);
  }
}
