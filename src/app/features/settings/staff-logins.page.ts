import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonNote,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { ApiService, type StaffLogin } from '../../core/cloud/api.service';
import { SyncService } from '../../core/cloud/sync.service';
import type { Role } from '../../core/cloud/workspace';
import { DbService } from '../../core/data/db.service';
import { UiService } from '../../core/services/ui.service';
import { ROLE } from '../../shared/labels';
import { ago } from '../jobs/jobs.ui';

interface StaffForm {
  id: string | null;
  name: string;
  phone: string;
  role: Role;
  employeeId: string;
  password: string;
}

const BLANK: StaffForm = { id: null, name: '', phone: '', role: 'technician', employeeId: '', password: '' };

/** Easy to read out over the phone: no look-alike letters. Replaced at the first sign-in. */
function firstPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const pick = [...crypto.getRandomValues(new Uint32Array(10))].map((n) => chars[n % chars.length]).join('');
  return `${pick.slice(0, 5)}-${pick.slice(5)}`;
}

/** The owner adds, changes and switches off sign-ins for the staff. Needs a connection. */
@Component({
  selector: 'app-staff-logins-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonButton,
    IonInput,
    IonNote,
    IonSelect,
    IonSelectOption,
    IonSpinner,
  ],
  templateUrl: './staff-logins.page.html',
  styles: `
    .row-title,
    .row-sub {
      display: block;
    }
    .off .avatar,
    .off .row-title {
      opacity: 0.6;
    }
    .row-actions {
      display: flex;
      flex-wrap: wrap;
      margin: 2px 0 0 -8px;

      ion-button {
        margin: 0;
        --padding-start: 8px;
        --padding-end: 8px;
      }
    }
    .add {
      flex: none;
      white-space: nowrap;
    }
    .give {
      margin: 0 0 14px;
      padding: 14px;
      border-radius: 12px;
      background: var(--bt-tint-success);
      line-height: 1.6;
    }
    .give strong {
      user-select: all;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
    }
    .centre {
      display: grid;
      justify-items: center;
      gap: 10px;
      padding: 24px;
    }
  `,
})
export class StaffLoginsPage {
  private readonly api = inject(ApiService);
  private readonly db = inject(DbService);
  private readonly sync = inject(SyncService);
  private readonly ui = inject(UiService);

  protected readonly roleLabel = ROLE;
  protected readonly ago = ago;
  protected readonly staff = signal<StaffLogin[] | null>(null);
  protected readonly loadError = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly form = signal<StaffForm | null>(null);
  /** Shown once after saving, so the owner can pass it on. */
  protected readonly handOver = signal<{ name: string; phone: string; password: string } | null>(null);

  protected readonly employees = computed(() =>
    this.db.employees
      .all()
      .filter((e) => e.active)
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadError.set('');
    try {
      this.staff.set(await this.api.staff());
    } catch (err) {
      this.loadError.set((err as Error).message);
    }
  }

  protected employeeName(id: string | null): string {
    return this.db.employees.get(id)?.name ?? '';
  }

  protected add(): void {
    this.open({ ...BLANK, password: firstPassword() });
  }

  protected edit(s: StaffLogin): void {
    this.open({ id: s.id, name: s.name, phone: s.phone, role: s.role, employeeId: s.employeeId ?? '', password: '' });
  }

  private open(form: StaffForm): void {
    this.error.set('');
    this.handOver.set(null);
    this.form.set(form);
  }

  /** Choosing the staff member fills in what is already known about them. */
  protected pickEmployee(id: string): void {
    const e = this.db.employees.get(id);
    this.form.update((f) =>
      f ? { ...f, employeeId: id, name: f.name || e?.name || '', phone: f.phone || e?.phone || '' } : f,
    );
  }

  protected set<K extends keyof StaffForm>(key: K, value: StaffForm[K]): void {
    this.form.update((f) => (f ? { ...f, [key]: value } : f));
  }

  protected newPassword(): void {
    this.set('password', firstPassword());
  }

  protected async save(): Promise<void> {
    const f = this.form();
    if (!f || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      // The server checks the staff record, so it has to be there first.
      if (f.employeeId && this.sync.pending()) await this.sync.now();
      const input = { name: f.name, role: f.role, employeeId: f.role === 'technician' ? f.employeeId : null };
      const saved = f.id
        ? await this.api.updateStaff(f.id, { ...input, ...(f.password ? { password: f.password } : {}) })
        : await this.api.addStaff({ ...input, phone: f.phone, password: f.password });
      if (f.password) this.handOver.set({ name: saved.name, phone: saved.phone, password: f.password });
      this.form.set(null);
      await this.load();
      if (!f.password) await this.ui.toast('Saved');
    } catch (err) {
      this.error.set((err as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected async setActive(s: StaffLogin, active: boolean): Promise<void> {
    if (!active) {
      const ok = await this.ui.confirm({
        header: `Switch off ${s.name}’s sign-in?`,
        message: 'They are signed out on every device at once. You can switch it on again later.',
        okText: 'Switch off',
        destructive: true,
      });
      if (!ok) return;
    }
    await this.change(() => this.api.updateStaff(s.id, { active }), active ? 'Switched on' : 'Switched off');
  }

  protected async remove(s: StaffLogin): Promise<void> {
    const ok = await this.ui.confirm({
      header: `Remove ${s.name}’s sign-in?`,
      message: 'Their work stays in the books. The mobile number can be used for a new sign-in.',
      okText: 'Remove',
      destructive: true,
    });
    if (ok) await this.change(() => this.api.removeStaff(s.id), 'Removed');
  }

  private async change(work: () => Promise<unknown>, done: string): Promise<void> {
    try {
      await work();
      await this.load();
      await this.ui.toast(done);
    } catch (err) {
      await this.ui.toast((err as Error).message, 'danger', 4000);
    }
  }
}
