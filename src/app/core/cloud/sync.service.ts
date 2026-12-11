import { computed, DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';

import { DbService } from '../data/db.service';
import { STORAGE_ADAPTER } from '../data/storage.adapter';
import { AuthService } from '../services/auth.service';
import { UiService } from '../services/ui.service';

import { ApiError, ApiService } from './api.service';
import { ChangeTracker } from './change-tracker';
import { restartApp, SESSION_KEY, WORKSPACE } from './workspace';

const REV_KEY = 'sync.rev';
const LAST_KEY = 'sync.last';

const PUSH_DELAY = 800;
const POLL_EVERY = 30_000;
/** Stop asking for news once nobody has touched the app for this long: it lets a free server sleep. */
const IDLE_AFTER = 5 * 60_000;
const RETRY = [5_000, 10_000, 20_000, 40_000, 60_000];
/** Taking longer than this usually means the server was asleep and is starting. */
const SLOW_AFTER = 4_000;
const BATCH = 500;

export type SyncState = 'synced' | 'syncing' | 'offline' | 'error';

/**
 * Keeps this device and the server in step. Every write is saved on the device first and
 * goes up in the background; changes from other people come down on the same trip.
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly db = inject(DbService);
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly ui = inject(UiService);
  private readonly storage = inject(STORAGE_ADAPTER);
  private readonly workspace = inject(WORKSPACE);
  private readonly doc = inject(DOCUMENT);

  private readonly tracker = new ChangeTracker(this.storage, (c) => this.db.rowsOf(c));
  private readonly rev = signal<number | null>(this.storage.read<number>(REV_KEY));

  readonly enabled = this.workspace.kind === 'cloud' && this.workspace.session !== null;
  readonly state = signal<SyncState>('synced');
  /** The server is taking long to answer; on the free plan it sleeps when unused. */
  readonly slow = signal(false);
  readonly error = signal('');
  readonly lastSynced = signal<string | null>(this.storage.read<string>(LAST_KEY));
  /** Records changed here and not yet on the server. */
  readonly pending = this.tracker.pending;
  /** The company's records have arrived on this device at least once. */
  readonly ready = computed(() => !this.enabled || this.rev() !== null);

  private timer?: ReturnType<typeof setTimeout>;
  private running?: Promise<void>;
  private failures = 0;
  private lastTouch = Date.now();
  private lastRun = 0;

  constructor() {
    if (!this.enabled) return;
    this.tracker.collections = this.db.collectionNames;
    this.db.onChange = (c, before, after) => {
      this.tracker.track(c, before, after);
      if (this.tracker.pending()) this.schedule(PUSH_DELAY);
    };

    const win = this.doc.defaultView!;
    const abort = new AbortController();
    inject(DestroyRef).onDestroy(() => {
      abort.abort();
      clearTimeout(this.timer);
      this.db.onChange = undefined;
    });
    const on = (type: string, run: (e: Event) => void) =>
      win.addEventListener(type, run, { signal: abort.signal, passive: true });
    const wake = () => {
      this.lastTouch = Date.now();
      if (Date.now() - this.lastRun > POLL_EVERY) this.schedule(0);
    };
    on('online', () => this.schedule(0));
    on('focus', wake);
    on('pointerdown', wake);
    on('keydown', wake);
    on('storage', (e) => this.onStorage(e as StorageEvent));
    this.doc.addEventListener('visibilitychange', () => this.doc.visibilityState === 'visible' && wake(), {
      signal: abort.signal,
    });
    this.schedule(0);
  }

  /** Sync at once; resolves when it is done, or rejects with the reason it could not. */
  async now(): Promise<void> {
    if (!this.enabled) return;
    clearTimeout(this.timer);
    await this.running;
    await this.run();
    if (this.state() === 'offline' || this.state() === 'error') throw new Error(this.error());
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), delay);
  }

  private run(): Promise<void> {
    this.running ??= this.exclusive(() => this.exchange()).finally(() => (this.running = undefined));
    return this.running;
  }

  /** Only one tab of the app talks to the server at a time. */
  private async exclusive(work: () => Promise<void>): Promise<void> {
    const locks = this.doc.defaultView?.navigator.locks;
    if (!locks) return work();
    await locks.request(`${this.workspace.prefix}sync`, () => work());
  }

  private async exchange(): Promise<void> {
    this.lastRun = Date.now();
    this.state.set('syncing');
    const slow = setTimeout(() => this.slow.set(true), SLOW_AFTER);
    try {
      for (let more = true; more;) {
        const out = this.tracker.outgoing(BATCH);
        const reply = await this.api.sync(this.rev() ?? 0, out.changes);
        if (this.auth.refresh(reply.user)) return;
        this.tracker.accept(reply, out.sent);
        this.setRev(reply.rev);
        this.report(reply);
        more = reply.more || out.more;
        // A company that was just created has no settings yet; its owner's device makes them.
        if (!more && !this.db.hasSettings && reply.user.role === 'owner') {
          this.db.startCompany({ name: reply.user.companyName, owner: reply.user.name, phone: reply.user.phone });
          more = true;
        }
      }
      this.failures = 0;
      this.error.set('');
      this.state.set('synced');
      const at = new Date().toISOString();
      this.lastSynced.set(at);
      this.storage.write(LAST_KEY, at);
      this.next();
    } catch (err) {
      this.fail(err);
    } finally {
      clearTimeout(slow);
      this.slow.set(false);
    }
  }

  private next(): void {
    if (this.tracker.pending()) this.schedule(PUSH_DELAY);
    else if (this.inUse()) this.schedule(POLL_EVERY);
  }

  private inUse(): boolean {
    return this.doc.visibilityState === 'visible' && Date.now() - this.lastTouch < IDLE_AFTER;
  }

  private fail(err: unknown): void {
    if (err instanceof ApiError && (err.status === 401 || err.code === 'must_change_password')) {
      this.auth.expire();
      return;
    }
    this.error.set(err instanceof Error ? err.message : String(err));
    this.state.set(err instanceof ApiError && err.status === 0 ? 'offline' : 'error');
    if (this.tracker.pending() || this.inUse()) this.schedule(RETRY[Math.min(this.failures++, RETRY.length - 1)]);
  }

  private report(reply: { renumbered: { from: string; to: string }[]; rejected: { reason: string }[] }): void {
    if (reply.renumbered.length) {
      const [r] = reply.renumbered;
      const rest = reply.renumbered.length - 1;
      void this.ui.toast(
        `${r.from} was already used on another device, so it is now ${r.to}${rest ? ` (and ${rest} more)` : ''}`,
        'medium',
        6000,
      );
    }
    if (reply.rejected.length) {
      const reasons = [...new Set(reply.rejected.map((r) => r.reason))];
      const n = reply.rejected.length;
      void this.ui.toast(
        `${n === 1 ? 'A change was' : `${n} changes were`} not accepted. ${reasons[0]}.`,
        'danger',
        8000,
      );
    }
  }

  private setRev(rev: number): void {
    this.rev.set(rev);
    this.storage.write(REV_KEY, rev);
  }

  /** Another tab wrote to this company's storage: show what it saved. */
  private onStorage(e: StorageEvent): void {
    // Signed out there: this tab must not keep showing the books.
    if (e.key === SESSION_KEY && !e.newValue) return restartApp();
    if (!e.key?.startsWith(this.workspace.prefix)) return;
    const key = e.key.slice(this.workspace.prefix.length);
    if (key === REV_KEY) this.rev.set(this.storage.read<number>(REV_KEY));
    else if (key === LAST_KEY) this.lastSynced.set(this.storage.read<string>(LAST_KEY));
    else if (key === 'sync.dirty') this.tracker.reload();
    else this.db.reload(key);
  }
}
