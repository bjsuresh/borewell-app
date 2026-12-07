import { InjectionToken } from '@angular/core';

import { environment } from '../../../environments/environment';

/**
 * Where collections are persisted. The app ships with on-device storage so it works
 * offline from day one. To move to a server, provide another implementation of this
 * interface (e.g. one that reads at start-up and syncs writes to `environment.apiBaseUrl`)
 * in `app.config.ts`; no feature code needs to change.
 */
export interface StorageAdapter {
  read<T>(key: string): T | null;
  write<T>(key: string, value: T): void;
  remove(key: string): void;
  keys(): string[];
}

export const STORAGE_ADAPTER = new InjectionToken<StorageAdapter>('STORAGE_ADAPTER');

export class LocalStorageAdapter implements StorageAdapter {
  constructor(private readonly prefix = environment.storagePrefix) {}

  read<T>(key: string): T | null {
    const raw = localStorage.getItem(this.prefix + key);
    if (raw == null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  write<T>(key: string, value: T): void {
    localStorage.setItem(this.prefix + key, JSON.stringify(value));
  }

  remove(key: string): void {
    localStorage.removeItem(this.prefix + key);
  }

  keys(): string[] {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(this.prefix))
      .map((k) => k.slice(this.prefix.length));
  }
}
