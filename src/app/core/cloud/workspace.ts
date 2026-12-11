import { InjectionToken } from '@angular/core';

import { environment } from '../../../environments/environment';

export type Role = 'owner' | 'office' | 'technician';

/** The signed-in person, as the server describes them. */
export interface CloudUser {
  id: string;
  companyId: string;
  companyName: string;
  phone: string;
  name: string;
  role: Role;
  /** Technicians: their record in `employees`. */
  employeeId: string | null;
  mustChangePassword: boolean;
}

export interface CloudSession {
  token: string;
  user: CloudUser;
}

/**
 * Where this run of the app keeps its books:
 * - `device`: no server is configured; everything stays on this device (version 1 behaviour).
 * - `demo`: a server is configured, but the person is looking around with sample data.
 * - `cloud`: the company's data on the server, with a copy on this device for offline work.
 *
 * It is worked out once at start-up. Signing in, signing out and entering or leaving the
 * demo reload the page, so no screen can be left showing another account's data.
 */
export interface Workspace {
  kind: 'device' | 'demo' | 'cloud';
  /** Prefix of every storage key this workspace uses. */
  prefix: string;
  /** Cloud only; null until someone signs in. */
  session: CloudSession | null;
}

const ROOT = environment.storagePrefix;
export const DEMO_KEY = `${ROOT}demo-mode`;
export const SESSION_KEY = `${ROOT}cloud-session`;
const DEMO_PREFIX = `${ROOT}demo.`;
const cloudPrefix = (userId: string) => `${ROOT}cloud.${userId}.`;

export function readSession(store: Storage = localStorage): CloudSession | null {
  try {
    const s = JSON.parse(store.getItem(SESSION_KEY) ?? 'null') as CloudSession | null;
    return s?.token && s.user?.id ? s : null;
  } catch {
    return null;
  }
}

export function resolveWorkspace(store: Storage = localStorage, apiBaseUrl = environment.apiBaseUrl): Workspace {
  if (!apiBaseUrl) return { kind: 'device', prefix: ROOT, session: null };
  if (store.getItem(DEMO_KEY)) return { kind: 'demo', prefix: DEMO_PREFIX, session: null };
  const session = readSession(store);
  return { kind: 'cloud', prefix: session ? cloudPrefix(session.user.id) : `${ROOT}cloud.`, session };
}

export const WORKSPACE = new InjectionToken<Workspace>('WORKSPACE', {
  providedIn: 'root',
  factory: () => resolveWorkspace(),
});

export function clearStorage(prefix: string, store: Storage = localStorage): void {
  for (const k of Object.keys(store)) if (k.startsWith(prefix)) store.removeItem(k);
}

/** Start the app again from its first page with whatever storage now says. */
export const restartApp = (): void => location.replace(document.baseURI);

/* ---------- Data left by version 1 on this device ---------- */

/** Version 1 kept its records directly under the root prefix. */
export function readVersion1Data(store: Storage = localStorage): Record<string, unknown> | null {
  if (!store.getItem(`${ROOT}bills`) || !store.getItem(`${ROOT}settings`)) return null;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(store)) {
    const name = k.slice(ROOT.length);
    if (!k.startsWith(ROOT) || !/^[a-zA-Z]+$/.test(name) || name === 'session' || name === 'pin') continue;
    try {
      out[name] = JSON.parse(store.getItem(k)!);
    } catch {
      return null;
    }
  }
  return out;
}
