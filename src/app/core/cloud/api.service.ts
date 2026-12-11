import { inject, Injectable } from '@angular/core';

import { environment } from '../../../environments/environment';

import type { Change, SyncReply } from './changes';
import { type CloudSession, type CloudUser, type Role, WORKSPACE } from './workspace';

export class ApiError extends Error {
  constructor(
    /** 0: the server could not be reached. */
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface StaffLogin {
  id: string;
  name: string;
  phone: string;
  role: Role;
  employeeId: string | null;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

export type StaffInput = Partial<Pick<StaffLogin, 'name' | 'phone' | 'role' | 'employeeId' | 'active'>> & {
  password?: string;
};

/** A free server sleeps when unused and needs about a minute to wake, so wait longer than that. */
const TIMEOUT_MS = 100_000;

/** Calls to the BoreTrack API (see `server/`). */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private token = inject(WORKSPACE).session?.token ?? '';

  /** Use a token before the page restarts with it (first password change after signing in). */
  useToken(token: string): void {
    this.token = token;
  }

  health(): Promise<{ signupCodeRequired: boolean; version: string }> {
    return this.call('GET', '/api/health');
  }

  signUp(body: {
    company: string;
    name: string;
    phone: string;
    password: string;
    signupCode?: string;
  }): Promise<CloudSession & { recoveryCode: string }> {
    return this.call('POST', '/api/auth/signup', body);
  }

  signIn(phone: string, password: string): Promise<CloudSession> {
    return this.call('POST', '/api/auth/login', { phone, password });
  }

  recover(phone: string, code: string, password: string): Promise<CloudSession & { recoveryCode: string }> {
    return this.call('POST', '/api/auth/recover', { phone, code, password });
  }

  signOut(): Promise<void> {
    return this.call('POST', '/api/auth/logout');
  }

  changePassword(current: string, next: string): Promise<void> {
    return this.call('POST', '/api/me/password', { current, next });
  }

  async newRecoveryCode(password: string): Promise<string> {
    const r = await this.call<{ recoveryCode: string }>('POST', '/api/me/recovery-code', { password });
    return r.recoveryCode;
  }

  async staff(): Promise<StaffLogin[]> {
    return (await this.call<{ users: StaffLogin[] }>('GET', '/api/users')).users;
  }

  async addStaff(input: StaffInput): Promise<StaffLogin> {
    return (await this.call<{ user: StaffLogin }>('POST', '/api/users', input)).user;
  }

  async updateStaff(id: string, input: StaffInput): Promise<StaffLogin> {
    return (await this.call<{ user: StaffLogin }>('PATCH', `/api/users/${id}`, input)).user;
  }

  removeStaff(id: string): Promise<void> {
    return this.call('DELETE', `/api/users/${id}`);
  }

  sync(since: number, changes: Change[]): Promise<SyncReply & { user: CloudUser }> {
    return this.call('POST', '/api/sync', { since, changes });
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(environment.apiBaseUrl.replace(/\/+$/, '') + path, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ApiError(0, 'offline', 'Can’t reach the server. Check your internet connection and try again.');
    }
    if (res.status === 204) return undefined as T;
    const data = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
    if (res.ok && data) return data;
    // Not from our API: the host's own error page while the server starts or restarts.
    if (!data?.error) throw new ApiError(0, 'starting', 'The server is not ready yet. Try again in a minute.');
    throw new ApiError(res.status, data.error, data.message ?? 'Something went wrong. Try again.');
  }
}
