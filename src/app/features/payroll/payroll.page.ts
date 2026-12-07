import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AlertController,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonLabel,
  IonMenuButton,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  calendarOutline,
  checkmarkDoneOutline,
  checkmarkCircleOutline,
  chevronBack,
  chevronForward,
  closeCircleOutline,
  helpCircleOutline,
  idCardOutline,
  removeCircleOutline,
  walletOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { AttendanceMark, Employee, ID } from '../../core/models';
import { PayrollService, type SalaryRow } from '../../core/services/payroll.service';
import { UiService } from '../../core/services/ui.service';
import { addDays, daysInMonth, formatINR, monthLabel, parseISODate, sum, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { EMPLOYEE_ROLE } from '../../shared/labels';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

type Tab = 'attendance' | 'salary' | 'staff';
const TABS: Tab[] = ['attendance', 'salary', 'staff'];

const pad = (n: number) => String(n).padStart(2, '0');

@Component({
  selector: 'app-payroll-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    IonLabel,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    StatCardComponent,
    EmptyStateComponent,
    InrPipe,
    NumPipe,
    LookupPipe,
  ],
  templateUrl: './payroll.page.html',
  styleUrl: './payroll.page.scss',
})
export class PayrollPage {
  /** Optional `?tab=salary|staff` deep link; attendance is the default. */
  readonly tab = input<string>();

  private readonly db = inject(DbService);
  protected readonly payroll = inject(PayrollService);
  private readonly ui = inject(UiService);
  private readonly alerts = inject(AlertController);

  protected readonly roles = EMPLOYEE_ROLE;
  protected readonly view = signal<Tab>('attendance');
  protected readonly todayIso = today();

  /* ---------- Attendance ---------- */

  protected readonly date = signal(this.todayIso);
  protected readonly isToday = computed(() => this.date() >= this.todayIso);
  protected readonly dayLabel = computed(() =>
    parseISODate(this.date()).toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  );
  protected readonly staff = this.payroll.activeEmployees;
  protected readonly marks = computed(() => this.payroll.marksFor(this.date()));
  protected readonly counts = computed(() => {
    const m = this.marks();
    const c = { P: 0, H: 0, A: 0, none: 0 };
    for (const e of this.staff()) {
      const v = m[e.id];
      if (v) c[v]++;
      else c.none++;
    }
    return c;
  });
  protected readonly markOptions: { key: AttendanceMark; label: string }[] = [
    { key: 'P', label: 'Present' },
    { key: 'H', label: 'Half day' },
    { key: 'A', label: 'Absent' },
  ];

  /* ---------- Salary ---------- */

  protected readonly currentMonth = this.todayIso.slice(0, 7);
  protected readonly month = signal(this.currentMonth);
  protected readonly monthName = computed(() => monthLabel(this.month(), 'long'));
  protected readonly monthDays = computed(() => daysInMonth(this.month()));
  protected readonly accounts = this.db.accounts.all;
  protected readonly payAccountId = signal<ID>(
    this.db.accounts.all().find((a) => a.kind === 'bank')?.id ?? this.db.accounts.all()[0]?.id ?? '',
  );

  /** Active staff, plus anyone inactive who still has money movement this month. */
  protected readonly sheet = computed(() =>
    this.payroll.salarySheet(this.month()).filter((r) => r.employee.active || r.gross || r.paid || r.advances),
  );
  protected readonly sheetTotals = computed(() => {
    const rows = this.sheet();
    return {
      gross: sum(rows, (r) => r.gross),
      advances: sum(rows, (r) => r.advances),
      paid: sum(rows, (r) => r.paid),
      due: sum(rows, (r) => r.due),
    };
  });

  /* ---------- Staff ---------- */

  protected readonly employees = computed(() =>
    [...this.db.employees.all()].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)),
  );

  constructor() {
    addIcons({
      add,
      calendarOutline,
      checkmarkDoneOutline,
      checkmarkCircleOutline,
      chevronBack,
      chevronForward,
      closeCircleOutline,
      helpCircleOutline,
      idCardOutline,
      removeCircleOutline,
      walletOutline,
    });

    // Follow `?tab=` on first load and when an existing page is returned to.
    effect(() => {
      const t = this.tab() as Tab | undefined;
      if (t && TABS.includes(t)) untracked(() => this.view.set(t));
    });
  }

  protected setView(v: unknown): void {
    if (TABS.includes(v as Tab)) this.view.set(v as Tab);
  }

  /* ---------- Attendance actions (save immediately) ---------- */

  protected shiftDay(n: number): void {
    const d = addDays(this.date(), n);
    if (d <= this.todayIso) this.date.set(d);
  }

  protected setDate(value: string): void {
    if (value && value <= this.todayIso) this.date.set(value);
  }

  protected mark(employeeId: ID, mark: AttendanceMark): void {
    this.payroll.saveDay(this.date(), { ...this.marks(), [employeeId]: mark });
  }

  protected markAllPresent(): void {
    const next = { ...this.marks() };
    for (const e of this.staff()) next[e.id] = 'P';
    this.payroll.saveDay(this.date(), next);
    void this.ui.toast(`All ${this.staff().length} marked present`);
  }

  /* ---------- Salary actions ---------- */

  protected shiftMonth(n: number): void {
    const [y, m] = this.month().split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    if (key <= this.currentMonth) this.month.set(key);
  }

  protected accountName(): string {
    return this.db.accounts.get(this.payAccountId())?.name ?? 'the chosen account';
  }

  protected async pay(row: SalaryRow): Promise<void> {
    if (!this.payAccountId()) return this.ui.toast('Add a cash or bank account first', 'danger');
    const alert = await this.alerts.create({
      header: `Pay ${row.employee.name}`,
      message: `Salary for ${this.monthName()} from ${this.accountName()}. Due: ${formatINR(row.due)}.`,
      inputs: [
        {
          name: 'amount',
          type: 'number',
          value: row.due || '',
          min: 1,
          placeholder: 'Amount ₹',
          attributes: { inputmode: 'decimal' },
        },
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Pay',
          role: 'confirm',
          handler: (data: { amount: string }) => {
            const amount = Number(data.amount);
            if (!(amount > 0)) {
              void this.ui.toast('Enter an amount above zero', 'danger');
              return false;
            }
            this.payroll.paySalary(row.employee, this.month(), amount, this.payAccountId(), this.todayIso);
            void this.ui.toast(`${formatINR(amount)} paid to ${row.employee.name}`);
            return true;
          },
        },
      ],
    });
    await alert.present();
  }

  protected async advance(employee: Employee): Promise<void> {
    if (!this.payAccountId()) return this.ui.toast('Add a cash or bank account first', 'danger');
    const alert = await this.alerts.create({
      header: `Advance to ${employee.name}`,
      message: `Paid today from ${this.accountName()}; deducted from this month's salary.`,
      inputs: [
        { name: 'amount', type: 'number', min: 1, placeholder: 'Amount ₹', attributes: { inputmode: 'decimal' } },
        { name: 'note', type: 'text', placeholder: 'Note (optional)' },
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Give advance',
          role: 'confirm',
          handler: (data: { amount: string; note: string }) => {
            const amount = Number(data.amount);
            if (!(amount > 0)) {
              void this.ui.toast('Enter an amount above zero', 'danger');
              return false;
            }
            this.payroll.giveAdvance(
              employee,
              amount,
              this.payAccountId(),
              this.todayIso,
              data.note?.trim() || undefined,
            );
            void this.ui.toast(`${formatINR(amount)} advance to ${employee.name}`);
            return true;
          },
        },
      ],
    });
    await alert.present();
  }

  protected payText(e: Employee): string {
    return `${formatINR(e.rate)} / ${e.payType === 'daily' ? 'day' : 'month'}`;
  }
}
