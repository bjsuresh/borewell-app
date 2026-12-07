import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  alertCircleOutline,
  calendarOutline,
  cashOutline,
  checkmarkOutline,
  downloadOutline,
  shieldCheckmarkOutline,
  timeOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { AmcContract } from '../../core/models';
import { AmcService } from '../../core/services/amc.service';
import { UiService } from '../../core/services/ui.service';
import { type AmcStatus, downloadCsv, parseISODate, sum, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { AMC_FREQUENCY, AMC_STATUS, AMC_STATUS_TONE } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

const STATUS_RANK: Record<AmcStatus, number> = { expiring: 0, active: 1, expired: 2, cancelled: 3 };

@Component({
  selector: 'app-amc-list-page',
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
    IonSearchbar,
    StatCardComponent,
    EmptyStateComponent,
    InrPipe,
    DayPipe,
    LookupPipe,
  ],
  templateUrl: './amc-list.page.html',
  styles: `
    .row-title,
    .row-sub {
      display: block;
    }
    .row-title .tag {
      margin-left: 6px;
      vertical-align: 1px;
    }
    .due-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px 12px;
      padding: 12px 16px;
      border-top: 1px solid var(--bt-border);
    }
    .due-row .row-main {
      flex: 1 1 200px;
      min-width: 0;
    }
    .due-row .row-title {
      font-weight: 600;
    }
    .due-row .row-sub {
      font-size: 12.5px;
      color: var(--bt-text-3);
    }
    .due-row ion-button {
      margin: 0;
    }
  `,
})
export class AmcListPage {
  private readonly db = inject(DbService);
  protected readonly svc = inject(AmcService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly frequency = AMC_FREQUENCY;
  protected readonly statusLabel = AMC_STATUS;
  protected readonly statusTone = AMC_STATUS_TONE;
  protected readonly todayIso = today();

  protected readonly query = signal('');
  protected readonly status = signal<AmcStatus | 'all'>('all');

  protected readonly statusChips: { key: AmcStatus | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'active', label: 'Active' },
    { key: 'expiring', label: 'Expiring soon' },
    { key: 'expired', label: 'Expired' },
    { key: 'cancelled', label: 'Cancelled' },
  ];

  protected readonly kpi = computed(() => {
    const running = this.svc.running();
    return {
      running: running.length,
      expiring: this.svc.expiring().length,
      value: sum(running, (c) => c.amount),
      due: this.svc.visitsDue().length,
    };
  });

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const st = this.status();
    const parties = this.db.parties.byId();
    return this.svc
      .contracts()
      .filter((c) => {
        if (st !== 'all' && this.svc.status(c) !== st) return false;
        if (!q) return true;
        return [c.contractNo, parties.get(c.customerId)?.name, c.place, c.coverage].join(' ').toLowerCase().includes(q);
      })
      .sort(
        (a, b) =>
          STATUS_RANK[this.svc.status(a)] - STATUS_RANK[this.svc.status(b)] || a.endDate.localeCompare(b.endDate),
      );
  });

  constructor() {
    addIcons({
      add,
      alertCircleOutline,
      calendarOutline,
      cashOutline,
      checkmarkOutline,
      downloadOutline,
      shieldCheckmarkOutline,
      timeOutline,
    });
  }

  protected leftText(c: AmcContract): string {
    const st = this.svc.status(c);
    if (st === 'cancelled') return 'Cancelled';
    if (st === 'expired') return 'Expired';
    return `${this.svc.daysLeft(c)}d left`;
  }

  protected async scheduleVisit(c: AmcContract): Promise<void> {
    const job = this.svc.scheduleVisit(c);
    await this.ui.toast(`${job.jobNo} on the board for ${this.shortDay(job.scheduledDate)}`);
    await this.router.navigate(['/jobs', job.id]);
  }

  protected async done(c: AmcContract): Promise<void> {
    const next = this.svc.markVisited(c, today());
    await this.ui.toast(
      next.nextVisit
        ? `Visit logged · next due ${this.shortDay(next.nextVisit)}`
        : 'Visit logged · no more visits in this contract',
    );
  }

  protected exportCsv(): void {
    const parties = this.db.parties.byId();
    downloadCsv(
      `amc-contracts-${today()}`,
      [
        'Contract no',
        'Customer',
        'Phone',
        'Place',
        'Coverage',
        'Start',
        'End',
        'Frequency',
        'Amount',
        'Next visit',
        'Days left',
        'Status',
        'Visits done',
      ],
      this.filtered().map((c) => {
        const p = parties.get(c.customerId);
        return [
          c.contractNo,
          p?.name,
          p?.phone,
          c.place,
          c.coverage,
          c.startDate,
          c.endDate,
          AMC_FREQUENCY[c.frequency],
          c.amount,
          c.nextVisit,
          this.svc.daysLeft(c),
          AMC_STATUS[this.svc.status(c)],
          c.visits.length,
        ];
      }),
    );
  }

  private shortDay(d: string | undefined): string {
    return d ? parseISODate(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'today';
  }
}
