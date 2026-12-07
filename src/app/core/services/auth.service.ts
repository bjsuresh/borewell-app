import { computed, inject, Injectable, signal } from '@angular/core';

import { STORAGE_ADAPTER } from '../data/storage.adapter';

export interface Session {
  phone: string;
  name: string;
  since: string;
}

const SESSION_KEY = 'session';
const PIN_KEY = 'pin';
export const DEMO_PIN = '1234';

/**
 * On-device sign-in with a 4-digit PIN. This keeps casual hands out of the books
 * on a shared phone; it is not server security. Replace `login()` with a call to
 * your backend (OTP or password) when one exists.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly storage = inject(STORAGE_ADAPTER);
  private readonly session = signal<Session | null>(this.storage.read<Session>(SESSION_KEY));

  readonly user = this.session.asReadonly();
  readonly isSignedIn = computed(() => this.session() !== null);

  login(phone: string, pin: string, name = 'Owner'): boolean {
    const expected = this.storage.read<string>(PIN_KEY) ?? DEMO_PIN;
    if (pin !== expected) return false;
    const s: Session = { phone, name, since: new Date().toISOString() };
    this.storage.write(SESSION_KEY, s);
    this.session.set(s);
    return true;
  }

  changePin(current: string, next: string): boolean {
    const expected = this.storage.read<string>(PIN_KEY) ?? DEMO_PIN;
    if (current !== expected || !/^\d{4}$/.test(next)) return false;
    this.storage.write(PIN_KEY, next);
    return true;
  }

  logout(): void {
    this.storage.remove(SESSION_KEY);
    this.session.set(null);
  }
}
