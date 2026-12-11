import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  arrowDownCircleOutline,
  arrowForward,
  buildOutline,
  ellipsisHorizontalCircleOutline,
  gitMergeOutline,
  syncOutline,
  waterOutline,
  calendarOutline,
  cashOutline,
  constructOutline,
  documentTextOutline,
  removeCircleOutline,
  shieldCheckmarkOutline,
  swapHorizontalOutline,
  trendingUpOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import { JOB_STAGES } from '../../core/models';
import { AmcService } from '../../core/services/amc.service';
import { AuthService } from '../../core/services/auth.service';
import { BillService } from '../../core/services/bill.service';
import { BillingService } from '../../core/services/billing.service';
import { ACTIVE_STAGES, JobService } from '../../core/services/job.service';
import { LedgerService } from '../../core/services/ledger.service';
import { StockService } from '../../core/services/stock.service';
import { inRange, lastMonths, monthLabel, monthRange, sum, today } from '../../core/utils';
import {
  BarChartComponent,
  type ChartGroup,
  type ChartSeries,
} from '../../shared/components/bar-chart/bar-chart.component';
import {
  BILL_STATUS,
  BILL_STATUS_TONE,
  JOB_PRIORITY,
  JOB_STAGE,
  JOB_STAGE_COLOR,
  JOB_STAGE_TONE,
  SERVICE_ICON,
  SERVICE_TYPE,
  VEHICLE_STATUS,
} from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

@Component({
  selector: 'app-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonIcon,
    IonButton,
    BarChartComponent,
    InrPipe,
    NumPipe,
    LookupPipe,
    DayPipe,
  ],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export class DashboardPage {
  private readonly auth = inject(AuthService);
  private readonly db = inject(DbService);
  protected readonly billsSvc = inject(BillService);
  protected readonly ledger = inject(LedgerService);
  protected readonly stock = inject(StockService);
  protected readonly jobsSvc = inject(JobService);
  protected readonly billing = inject(BillingService);
  protected readonly amc = inject(AmcService);

  protected readonly stages = JOB_STAGES;
  protected readonly todayIso = today();
  protected readonly stageLabel = JOB_STAGE;
  protected readonly stageTone = JOB_STAGE_TONE;
  protected readonly stageColor = JOB_STAGE_COLOR;
  protected readonly serviceType = SERVICE_TYPE;
  protected readonly serviceIcon = SERVICE_ICON;
  protected readonly priority = JOB_PRIORITY;

  /** Today's work: scheduled for today, plus anything still in progress. */
  protected readonly todaysJobs = computed(() => {
    const t = today();
    return this.jobsSvc
      .jobs()
      .filter((j) => j.stage === 'in_progress' || (j.scheduledDate === t && ACTIVE_STAGES.includes(j.stage)))
      .sort((a, b) => Number(b.stage === 'in_progress') - Number(a.stage === 'in_progress'));
  });

  protected readonly crew = computed(() => {
    const load = this.jobsSvc.activeByTechnician();
    return this.jobsSvc
      .technicians()
      .filter((e) => e.role === 'technician' || load.has(e.id))
      .map((e) => ({ employee: e, active: load.get(e.id) ?? 0 }));
  });

  private readonly monthInvoices = computed(() => this.db.invoices.all().filter((i) => inRange(i.date, this.month)));

  protected readonly statusLabel = BILL_STATUS;
  protected readonly statusTone = BILL_STATUS_TONE;
  protected readonly vehicleStatus = VEHICLE_STATUS;
  protected readonly company = computed(() => this.db.settings().company);
  /** With a server, the first name of the person signed in; otherwise the owner named in Settings. */
  protected readonly greetName = computed(() => {
    const words = (this.auth.user()?.name ?? '').split(' ');
    // "K. Ravi" is Ravi: skip initials.
    if (this.auth.isCloud) return words.find((w) => w.replace('.', '').length > 1) ?? words[0];
    return this.company().owner.split(' ').at(-1);
  });

  protected readonly greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  })();
  protected readonly todayLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  private readonly month = monthRange(0);
  protected readonly monthName = monthLabel(this.month.from.slice(0, 7), 'long');

  private readonly monthBills = computed(() => this.db.bills.all().filter((b) => inRange(b.date, this.month)));

  protected readonly kpi = computed(() => {
    const bills = this.monthBills();
    const txns = this.db.transactions.all().filter((t) => inRange(t.date, this.month));
    const collected = sum(
      txns.filter((t) => t.kind === 'in'),
      (t) => t.amount,
    );
    const spent = sum(
      txns.filter((t) => t.kind === 'out'),
      (t) => t.amount,
    );
    const invoices = this.monthInvoices();
    return {
      billed: sum(bills, (b) => b.total) + sum(invoices, (i) => i.total),
      invoices: invoices.length,
      points: bills.length,
      feet: sum(bills, (b) => b.depthFt),
      collected,
      spent,
    };
  });

  protected readonly chartSeries: ChartSeries[] = [
    { name: 'Billed', slot: 1 },
    { name: 'Collected', slot: 3 },
    { name: 'Expenses', slot: 2 },
  ];

  protected readonly chartGroups = computed<ChartGroup[]>(() => {
    const months = lastMonths(6);
    const bills = this.db.bills.all();
    const invoices = this.db.invoices.all();
    const txns = this.db.transactions.all();
    return months
      .map((m) => [
        monthLabel(m),
        sum(
          bills.filter((b) => b.date.startsWith(m)),
          (b) => b.total,
        ) +
          sum(
            invoices.filter((i) => i.date.startsWith(m)),
            (i) => i.total,
          ),
        sum(
          txns.filter((t) => t.kind === 'in' && t.date.startsWith(m)),
          (t) => t.amount,
        ),
        sum(
          txns.filter((t) => t.kind === 'out' && t.date.startsWith(m)),
          (t) => t.amount,
        ),
      ])
      .map(([label, ...values]) => ({ label: label as string, values: values as number[] }));
  });

  protected readonly rigs = computed(() => {
    const bills = this.monthBills();
    const fuel = this.db.fuel.all().filter((f) => inRange(f.date, this.month));
    return this.db.vehicles
      .all()
      .filter((v) => v.kind === 'rig')
      .map((v) => {
        const mine = bills.filter((b) => b.vehicleId === v.id);
        return {
          vehicle: v,
          points: mine.length,
          feet: sum(mine, (b) => b.depthFt),
          billed: sum(mine, (b) => b.total),
          litres: sum(
            fuel.filter((f) => f.vehicleId === v.id),
            (f) => f.litres,
          ),
          last: mine.reduce<string | undefined>((d, b) => (!d || b.date > d ? b.date : d), undefined),
        };
      });
  });

  protected readonly recentBills = computed(() => this.billsSvc.bills().slice(0, 6));

  protected readonly accounts = computed(() =>
    this.db.accounts.all().map((a) => ({ account: a, balance: this.ledger.accountBalances().get(a.id) ?? 0 })),
  );

  protected readonly toCollect = computed(() =>
    this.db.parties
      .all()
      .map((p) => ({ party: p, balance: this.ledger.balanceOf(p) }))
      .filter((r) => r.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 5),
  );

  constructor() {
    addIcons({
      arrowForward,
      cashOutline,
      removeCircleOutline,
      swapHorizontalOutline,
      calendarOutline,
      alertCircleOutline,
      trendingUpOutline,
      constructOutline,
      documentTextOutline,
      shieldCheckmarkOutline,
      arrowDownCircleOutline,
      waterOutline,
      buildOutline,
      syncOutline,
      gitMergeOutline,
      ellipsisHorizontalCircleOutline,
    });
  }
}
