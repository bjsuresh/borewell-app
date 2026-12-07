import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  calendarOutline,
  callOutline,
  checkmarkOutline,
  closeCircleOutline,
  createOutline,
  documentTextOutline,
  logoWhatsapp,
  refreshOutline,
  shieldCheckmarkOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import { AmcService } from '../../core/services/amc.service';
import { BillingService } from '../../core/services/billing.service';
import { UiService } from '../../core/services/ui.service';
import { daysBetween, formatINR, parseISODate, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { AMC_FREQUENCY, AMC_STATUS, AMC_STATUS_TONE, INVOICE_STATUS, INVOICE_STATUS_TONE } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe } from '../../shared/pipes/inr.pipe';

@Component({
  selector: 'app-amc-detail-page',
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
    IonIcon,
    IonInput,
    EmptyStateComponent,
    InrPipe,
    DayPipe,
  ],
  templateUrl: './amc-detail.page.html',
  styles: `
    .period {
      margin-top: 16px;
    }
    .period-bar {
      height: 8px;
      margin-top: 6px;
      border-radius: 999px;
      background: var(--bt-tint-neutral);
      overflow: hidden;
    }
    .period-bar span {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--ion-color-primary);
    }
    .period-bar.warn span {
      background: var(--ion-color-warning);
    }
    .period-bar.over span {
      background: var(--ion-color-danger);
    }
    .period-text {
      display: flex;
      justify-content: space-between;
      margin-top: 4px;
      font-size: 12px;
      color: var(--bt-text-3);
    }
    .next-date {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 22px;
      font-weight: 750;
    }
    .done-form {
      display: grid;
      grid-template-columns: minmax(0, 200px) auto;
      gap: 8px;
      align-items: end;
      margin-top: 14px;
    }
    .row-title,
    .row-sub {
      display: block;
    }
    .renew-form {
      display: grid;
      gap: 10px;
    }
  `,
})
export class AmcDetailPage {
  readonly id = input.required<string>();

  private readonly db = inject(DbService);
  protected readonly svc = inject(AmcService);
  protected readonly billing = inject(BillingService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly frequency = AMC_FREQUENCY;
  protected readonly statusLabel = AMC_STATUS;
  protected readonly statusTone = AMC_STATUS_TONE;
  protected readonly invStatus = INVOICE_STATUS;
  protected readonly invTone = INVOICE_STATUS_TONE;
  protected readonly todayIso = today();

  protected readonly c = computed(() => this.db.amc.get(this.id()));
  protected readonly customer = computed(() => this.db.parties.get(this.c()?.customerId));
  protected readonly status = computed(() => {
    const c = this.c();
    return c ? this.svc.status(c) : 'active';
  });
  protected readonly daysLeft = computed(() => {
    const c = this.c();
    return c ? this.svc.daysLeft(c) : 0;
  });

  /** Share of the contract period gone, 0–100. */
  protected readonly elapsed = computed(() => {
    const c = this.c();
    if (!c) return 0;
    const total = Math.max(1, daysBetween(c.startDate, c.endDate));
    return Math.min(100, Math.max(0, Math.round((daysBetween(c.startDate, this.todayIso) / total) * 100)));
  });

  protected readonly visitJob = computed(() => {
    const c = this.c();
    return c ? this.svc.openVisitJob(c) : undefined;
  });
  /** Newest first, with the job number resolved and a note that doesn't just repeat it. */
  protected readonly visits = computed(() =>
    [...(this.c()?.visits ?? [])].reverse().map((v) => {
      const jobNo = v.jobId ? (this.db.jobs.get(v.jobId)?.jobNo ?? 'Job') : '';
      const note = v.note && v.note !== jobNo ? v.note : '';
      return { ...v, jobNo, text: note || (jobNo ? '' : 'Logged by hand') };
    }),
  );
  protected readonly invoices = computed(() => {
    const c = this.c();
    return c ? [...this.svc.invoices(c)].sort((a, b) => b.date.localeCompare(a.date)) : [];
  });
  protected readonly renewal = computed(() => {
    const c = this.c();
    return c ? this.svc.renewal(c) : undefined;
  });
  protected readonly renewedFrom = computed(() => this.db.amc.get(this.c()?.renewedFromId));
  protected readonly canRenew = computed(
    () => !this.renewal() && (this.status() === 'expiring' || this.status() === 'expired'),
  );

  protected doneDate = today();
  protected renewAmount: number | null = null;

  constructor() {
    addIcons({
      add,
      calendarOutline,
      callOutline,
      checkmarkOutline,
      closeCircleOutline,
      createOutline,
      documentTextOutline,
      logoWhatsapp,
      refreshOutline,
      shieldCheckmarkOutline,
    });
  }

  protected async scheduleVisit(): Promise<void> {
    const c = this.c();
    if (!c) return;
    const job = this.svc.scheduleVisit(c);
    await this.ui.toast(`${job.jobNo} is on the board`);
    await this.router.navigate(['/jobs', job.id]);
  }

  protected async markDone(): Promise<void> {
    const c = this.c();
    if (!c) return;
    if (!this.doneDate) return this.ui.toast('Choose the visit date', 'danger');
    if (this.doneDate > this.todayIso) return this.ui.toast('A visit can’t be logged in the future', 'danger');
    const next = this.svc.markVisited(c, this.doneDate);
    await this.ui.toast(
      next.nextVisit
        ? `Visit logged · next due ${this.short(next.nextVisit)}`
        : 'Visit logged · no more visits in this contract',
    );
  }

  protected whatsapp(): void {
    const c = this.c();
    if (!c) return;
    const phone = (this.customer()?.phone ?? '').replace(/\D/g, '');
    const to = phone.length === 10 ? `91${phone}` : phone;
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(this.svc.reminderText(c))}`, '_blank', 'noopener');
  }

  protected async cancel(): Promise<void> {
    const c = this.c();
    if (!c) return;
    const ok = await this.ui.confirm({
      header: `Cancel ${c.contractNo}?`,
      message: 'No more visits will be due. Its visit history and invoices stay.',
      okText: 'Cancel contract',
      destructive: true,
    });
    if (!ok) return;
    this.svc.cancel(c);
    await this.ui.toast(`${c.contractNo} cancelled`, 'medium');
  }

  protected async renew(): Promise<void> {
    const c = this.c();
    if (!c) return;
    const amount = this.renewAmount === null ? c.amount : Number(this.renewAmount);
    if (Number.isNaN(amount) || amount < 0) return this.ui.toast('Enter the renewal amount', 'danger');
    const next = this.svc.renew(c, amount);
    await this.ui.toast(`Renewed as ${next.contractNo} for ${formatINR(amount)}`);
    await this.router.navigate(['/amc', next.id]);
  }

  private short(d: string): string {
    return parseISODate(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
}
