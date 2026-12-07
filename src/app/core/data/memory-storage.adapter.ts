import type { StorageAdapter } from './storage.adapter';

/** Non-persistent adapter for unit tests and previews. */
export class MemoryStorageAdapter implements StorageAdapter {
  private readonly data = new Map<string, string>();

  constructor(initial: Record<string, unknown> = {}) {
    for (const [k, v] of Object.entries(initial)) this.data.set(k, JSON.stringify(v));
  }

  read<T>(key: string): T | null {
    const raw = this.data.get(key);
    return raw == null ? null : (JSON.parse(raw) as T);
  }

  write<T>(key: string, value: T): void {
    this.data.set(key, JSON.stringify(value));
  }

  remove(key: string): void {
    this.data.delete(key);
  }

  keys(): string[] {
    return [...this.data.keys()];
  }
}
