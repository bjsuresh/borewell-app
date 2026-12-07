import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  alertCircleOutline,
  checkmarkCircleOutline,
  clipboardOutline,
  documentTextOutline,
  downloadOutline,
  hourglassOutline,
  timeOutline,
  trendingUpOutline,
  walletOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { DateRange, QuoteStatus } from '../../core/models';
import { BillingService, type InvoiceStatus } from '../../core/services/billing.service';
import { downloadCsv, formatINR, inRange, monthRange, sum } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PeriodFilterComponent } from '../../shared/components/period-filter.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { INVOICE_STATUS, INVOICE_STATUS_TONE, QUOTE_STATUS, QUOTE_STATUS_TONE } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

type Tab = 'invoices' | 'quotes';

@Component({
  selector: 'app-billing-page',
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
    IonSegment,
    IonSegmentButton,
    StatCardComponent,
    EmptyStateComponent,
    PeriodFilterComponent,
    InrPipe,
    DayPipe,
    LookupPipe,
  ],
  templateUrl: './billing.page.html',
  styles: `
    .row-title,
    .row-sub {
      display: block;
    }
    .row-sub .tag {
      margin-left: 4px;
      vertical-align: 1px;
    }
    .tabs {
      max-width: 360px;
      margin-bottom: 14px;
    }
  `,
})
export class BillingPage {
  /** Query param `?tab=quotes` opens the quotations list. */
  readonly tab = input<string>();

  private readonly db = inject(DbService);
  private readonly router = inject(Router);
  protected readonly svc = inject(BillingService);

  protected readonly invoiceStatus = INVOICE_STATUS;
  protected readonly invoiceTone = INVOICE_STATUS_TONE;
  protected readonly quoteStatus = QUOTE_STATUS;
  protected readonly quoteTone = QUOTE_STATUS_TONE;

  protected readonly active = computed<Tab>(() => (this.tab() === 'quotes' ? 'quotes' : 'invoices'));
  protected readonly range = signal<DateRange>(monthRange(0));
  protected readonly query = signal('');
  protected readonly status = signal<string>('all');

  protected readonly invoiceChips: { key: InvoiceStatus | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'due', label: 'Due' },
    { key: 'partial', label: 'Part paid' },
    { key: 'overdue', label: 'Overdue' },
    { key: 'paid', label: 'Paid' },
  ];

  protected readonly quoteChips: { key: QuoteStatus | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'draft', label: 'Draft' },
    { key: 'sent', label: 'Sent' },
    { key: 'accepted', label: 'Accepted' },
    { key: 'declined', label: 'Declined' },
  ];

  protected readonly chips = computed(() => (this.active() === 'quotes' ? this.quoteChips : this.invoiceChips));

  /** Text a row can be found by: document number, customer, job number. */
  private haystack(no: string, customerId: string, jobId?: string): string {
    const job = jobId ? this.db.jobs.get(jobId)?.jobNo : '';
    return [no, this.db.parties.get(customerId)?.name, job].join(' ').toLowerCase();
  }

  protected readonly invoices = computed(() => {
    const q = this.query().trim().toLowerCase();
    const st = this.status();
    const r = this.range();
    return this.svc.invoices().filter((i) => {
      if (!inRange(i.date, r)) return false;
      if (st !== 'all' && this.svc.status(i) !== st) return false;
      return !q || this.haystack(i.invoiceNo, i.customerId, i.jobId).includes(q);
    });
  });

  protected readonly quotes = computed(() => {
    const q = this.query().trim().toLowerCase();
    const st = this.status();
    const r = this.range();
    return this.svc.quotes().filter((x) => {
      if (!inRange(x.date, r)) return false;
      if (st !== 'all' && x.status !== st) return false;
      return !q || this.haystack(x.quoteNo, x.customerId, x.jobId).includes(q);
    });
  });

  protected readonly invoiceKpi = computed(() => {
    const rows = this.invoices();
    const overdue = rows.filter((i) => this.svc.status(i) === 'overdue');
    const overdueAmount = sum(overdue, (i) => this.svc.balance(i));
    return {
      invoiced: sum(rows, (i) => i.total),
      received: sum(rows, (i) => this.svc.received(i)),
      due: sum(rows, (i) => this.svc.balance(i)),
      overdue: overdue.length,
      overdueHint: overdue.length ? `${formatINR(overdueAmount)} past due` : 'None past due',
    };
  });

  protected readonly quoteKpi = computed(() => {
    const rows = this.quotes();
    const accepted = rows.filter((q) => q.status === 'accepted');
    const sent = rows.filter((q) => q.status === 'sent');
    const decided = rows.filter((q) => q.status === 'accepted' || q.status === 'declined').length;
    return {
      count: rows.length,
      value: sum(rows, (q) => q.total),
      accepted: accepted.length,
      acceptedHint: decided ? `${Math.round((accepted.length / decided) * 100)}% of decided` : 'None decided yet',
      sent: sent.length,
      sentHint: sent.length ? `${formatINR(sum(sent, (q) => q.total))} quoted` : 'Nothing waiting',
    };
  });

  constructor() {
    addIcons({
      add,
      alertCircleOutline,
      checkmarkCircleOutline,
      clipboardOutline,
      documentTextOutline,
      downloadOutline,
      hourglassOutline,
      timeOutline,
      trendingUpOutline,
      walletOutline,
    });
  }

  protected switchTab(value: unknown): void {
    const tab: Tab = value === 'quotes' ? 'quotes' : 'invoices';
    if (tab === this.active()) return;
    this.status.set('all');
    void this.router.navigate([], { queryParams: { tab: tab === 'quotes' ? 'quotes' : null }, replaceUrl: true });
  }

  protected jobNo(jobId?: string): string {
    return jobId ? (this.db.jobs.get(jobId)?.jobNo ?? '') : '';
  }

  /** GST sales register of the invoices on screen, for the accountant / GSTR-1. */
  protected exportRegister(): void {
    const company = this.db.settings().company;
    const rows = [...this.invoices()].reverse().map((i) => {
      const c = this.db.parties.get(i.customerId);
      return [
        i.invoiceNo,
        i.date,
        c?.name ?? '',
        c?.gstin ?? '',
        i.interState ? 'Inter-state' : company.state || 'Intra-state',
        i.taxable,
        i.cgst,
        i.sgst,
        i.igst,
        i.roundOff,
        i.total,
        this.svc.received(i),
        this.svc.balance(i),
      ];
    });
    const { from, to } = this.range();
    const period = from > '2000-01-01' ? `-${from}-to-${to}` : '';
    downloadCsv(
      `gst-sales-register${period}`,
      [
        'Invoice no',
        'Date',
        'Customer',
        'Customer GSTIN',
        'Place of supply',
        'Taxable',
        'CGST',
        'SGST',
        'IGST',
        'Round off',
        'Total',
        'Received',
        'Balance',
      ],
      rows,
    );
  }
}
