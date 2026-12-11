import { computed, inject, Injectable, signal } from '@angular/core';

import { ApiService } from '../cloud/api.service';
import {
  clearStorage,
  type CloudSession,
  type CloudUser,
  DEMO_KEY,
  restartApp,
  type Role,
  SESSION_KEY,
  WORKSPACE,
} from '../cloud/workspace';
import { STORAGE_ADAPTER } from '../data/storage.adapter';

export interface Session {
  phone: string;
  name: string;
  since: string;
}

const DEVICE_SESSION_KEY = 'session';
const PIN_KEY = 'pin';
/** Set when the server ended the session, so the sign-in page can say why. */
const EXPIRED_KEY = `${SESSION_KEY}-expired`;
export const DEMO_PIN = '1234';

/**
 * Who is using the app.
 *
 * With a server (`cloud`): mobile number and password, checked by the API, with a role.
 * Without one (`device`): a 4-digit PIN that keeps casual hands out of the books on a
 * shared phone; it is not server security.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly storage = inject(STORAGE_ADAPTER);
  private readonly api = inject(ApiService);
  readonly workspace = inject(WORKSPACE);

  private readonly session = signal<Session | null>(this.current());
  private readonly cloudUser = signal<CloudUser | null>(this.workspace.session?.user ?? null);

  readonly user = this.session.asReadonly();
  readonly isSignedIn = computed(() => this.session() !== null);
  readonly isCloud = this.workspace.kind === 'cloud';
  readonly isDemo = this.workspace.kind === 'demo';

  /** On a device without a server, whoever knows the PIN is the owner. */
  readonly role = computed<Role>(() => this.cloudUser()?.role ?? 'owner');
  readonly isOwner = computed(() => this.role() === 'owner');
  /** Owner and office staff work in the books; technicians only see their jobs. */
  readonly isOffice = computed(() => this.role() !== 'technician');
  readonly companyName = computed(() => this.cloudUser()?.companyName ?? '');

  private current(): Session | null {
    switch (this.workspace.kind) {
      case 'demo':
        return { name: 'Demo owner', phone: 'Sample data', since: '' };
      case 'cloud': {
        const user = this.workspace.session?.user;
        return user && !user.mustChangePassword ? { name: user.name, phone: user.phone, since: '' } : null;
      }
      default:
        return this.storage.read<Session>(DEVICE_SESSION_KEY);
    }
  }

  /* ---------- With a server ---------- */

  /** Keep the session and open the app with that person's company. */
  enter(session: CloudSession): void {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    localStorage.removeItem(EXPIRED_KEY);
    restartApp();
  }

  /**
   * Takes over what the server says about this person. Returns true when their role
   * changed: the copy on this device is then dropped and the app restarts.
   */
  refresh(user: CloudUser): boolean {
    const old = this.cloudUser();
    const token = this.workspace.session?.token;
    if (!old || !token || JSON.stringify(old) === JSON.stringify(user)) return false;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ token, user } satisfies CloudSession));
    this.cloudUser.set(user);
    this.session.set({ name: user.name, phone: user.phone, since: '' });
    if (old.role === user.role && old.employeeId === user.employeeId) return false;
    clearStorage(this.workspace.prefix);
    restartApp();
    return true;
  }

  /** The server no longer accepts this session. Unsent work stays on the device for the next sign-in. */
  expire(): void {
    localStorage.removeItem(SESSION_KEY);
    localStorage.setItem(EXPIRED_KEY, '1');
    restartApp();
  }

  get wasExpired(): boolean {
    return this.isCloud && localStorage.getItem(EXPIRED_KEY) !== null;
  }

  startDemo(): void {
    localStorage.setItem(DEMO_KEY, '1');
    restartApp();
  }

  /* ---------- On this device only ---------- */

  login(phone: string, pin: string, name = 'Owner'): boolean {
    const expected = this.storage.read<string>(PIN_KEY) ?? DEMO_PIN;
    if (pin !== expected) return false;
    const s: Session = { phone, name, since: new Date().toISOString() };
    this.storage.write(DEVICE_SESSION_KEY, s);
    this.session.set(s);
    return true;
  }

  changePin(current: string, next: string): boolean {
    const expected = this.storage.read<string>(PIN_KEY) ?? DEMO_PIN;
    if (current !== expected || !/^\d{4}$/.test(next)) return false;
    this.storage.write(PIN_KEY, next);
    return true;
  }

  /* ---------- Both ---------- */

  /** Leaves nothing of the company on a shared phone. Returns true when the app is restarting. */
  async logout(): Promise<boolean> {
    if (this.isDemo) {
      localStorage.removeItem(DEMO_KEY);
      clearStorage(this.workspace.prefix);
    } else if (this.isCloud) {
      await Promise.race([this.api.signOut().catch(() => undefined), new Promise((r) => setTimeout(r, 4000))]);
      localStorage.removeItem(SESSION_KEY);
      clearStorage(this.workspace.prefix);
    } else {
      this.storage.remove(DEVICE_SESSION_KEY);
      this.session.set(null);
      return false;
    }
    restartApp();
    return true;
  }
}
