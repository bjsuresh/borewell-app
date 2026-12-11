import { InjectionToken, signal } from '@angular/core';

import { environment } from '../../../environments/environment';

/**
 * Where collections are kept on this device. Reads and writes are always local, so the
 * app works without a signal; when it is connected to a server, `core/cloud/sync.service.ts`
 * carries changes up and down in the background. Feature code does not need to know.
 */
export interface StorageAdapter {
  read<T>(key: string): T | null;
  write<T>(key: string, value: T): void;
  remove(key: string): void;
  keys(): string[];
}

/** True once the browser refused to save because its space for this app is used up. */
export const storageFull = signal(false);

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
    try {
      localStorage.setItem(this.prefix + key, JSON.stringify(value));
    } catch (err) {
      // Keep working from memory instead of failing in the middle of saving a bill.
      if (!(err instanceof DOMException)) throw err;
      storageFull.set(true);
    }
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
