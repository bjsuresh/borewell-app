import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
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
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  arrowForwardOutline,
  checkmarkCircleOutline,
  clipboardOutline,
  closeCircleOutline,
  constructOutline,
  createOutline,
  documentTextOutline,
  logoWhatsapp,
  printOutline,
  sendOutline,
  settingsOutline,
  shareSocialOutline,
  shieldCheckmarkOutline,
  trashOutline,
  walletOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { Invoice, Quotation, QuoteStatus } from '../../core/models';
import { BillingService } from '../../core/services/billing.service';
import { UiService } from '../../core/services/ui.service';
import { computeTax, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { INVOICE_STATUS, INVOICE_STATUS_TONE, QUOTE_STATUS, QUOTE_STATUS_TONE } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { NumPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

import { amountInWords } from './amount-words';
import { RupeePipe } from './rupee.pipe';
import { UpiQrComponent } from './upi-qr.component';

type Kind = 'invoice' | 'quote';

@Component({
  selector: 'app-tax-doc-detail-page',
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
    IonSelect,
    IonSelectOption,
    EmptyStateComponent,
    UpiQrComponent,
    RupeePipe,
    NumPipe,
    DayPipe,
    LookupPipe,
  ],
  templateUrl: './tax-doc-detail.page.html',
  styles: `
    .row-title,
    .row-sub {
      display: block;
    }
    .status-card {
      display: grid;
      gap: 12px;
    }
    .due span {
      display: block;
      font-size: 13px;
      color: var(--bt-text-3);
    }
    .due strong {
      font-size: 28px;
      font-weight: 800;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }
    .pay-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .actions-row ion-button {
      flex: 1 1 auto;
    }
    .words {
      margin: 0 0 12px;
      font-size: 13px;
      font-weight: 600;
    }
    .doc-side {
      display: grid;
      gap: 12px;
      align-content: start;
      font-size: 13px;
    }
    .doc-side p {
      margin: 0;
    }
    .hint {
      color: var(--bt-text-3);
    }
    .hint a {
      color: var(--ion-color-primary);
    }
    .summary-label {
      margin: 14px 0 0;
    }
  `,
})
export class TaxDocDetailPage {
  readonly kind = input.required<Kind>();
  readonly id = input.required<string>();

  private readonly db = inject(DbService);
  protected readonly svc = inject(BillingService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly invoiceStatus = INVOICE_STATUS;
  protected readonly invoiceTone = INVOICE_STATUS_TONE;
  protected readonly quoteStatus = QUOTE_STATUS;
  protected readonly quoteTone = QUOTE_STATUS_TONE;
  protected readonly quoteActions: { status: QuoteStatus; label: string; icon: string }[] = [
    { status: 'sent', label: 'Mark sent', icon: 'send-outline' },
    { status: 'accepted', label: 'Accepted', icon: 'checkmark-circle-outline' },
    { status: 'declined', label: 'Declined', icon: 'close-circle-outline' },
  ];

  protected readonly settings = this.db.settings;
  protected readonly company = computed(() => this.db.settings().company);
  protected readonly accounts = this.db.accounts.all;

  protected readonly invoice = computed(() =>
    this.kind() === 'invoice' ? this.db.invoices.get(this.id()) : undefined,
  );
  protected readonly quote = computed(() => (this.kind() === 'quote' ? this.db.quotations.get(this.id()) : undefined));
  protected readonly doc = computed<Invoice | Quotation | undefined>(() => this.invoice() ?? this.quote());
  protected readonly docNo = computed(() => {
    const d = this.doc();
    return d ? ('invoiceNo' in d ? d.invoiceNo : d.quoteNo) : '';
  });

  protected readonly customer = computed(() => this.db.parties.get(this.doc()?.customerId));
  protected readonly job = computed(() => this.db.jobs.get(this.doc()?.jobId));
  protected readonly contract = computed(() => this.db.amc.get(this.invoice()?.amcId));
  protected readonly fromQuote = computed(() => this.db.quotations.get(this.invoice()?.quotationId));
  /** Invoice already raised from this quotation, if any. */
  protected readonly converted = computed(() => {
    const q = this.quote();
    return q ? this.db.invoices.all().find((i) => i.quotationId === q.id) : undefined;
  });

  protected readonly tax = computed(() => {
    const d = this.doc();
    return d ? computeTax(d.lines, d.interState) : undefined;
  });
  /** The GST rate when every line shares one, for "CGST @ 9%" labels. */
  protected readonly singleRate = computed(() => {
    const t = this.tax();
    return t && t.byRate.length === 1 ? t.byRate[0].gstRate : null;
  });
  protected readonly words = computed(() => amountInWords(this.doc()?.total ?? 0));
  protected readonly upi = computed(() => {
    const inv = this.invoice();
    return inv ? this.svc.upiLink(inv) : '';
  });
  protected readonly payments = computed(() => this.svc.payments(this.id()));

  protected readonly showPay = signal(false);
  protected pay = {
    amount: null as number | null,
    accountId: this.db.accounts.all()[0]?.id ?? '',
    date: today(),
    note: '',
  };

  constructor() {
    addIcons({
      arrowForwardOutline,
      checkmarkCircleOutline,
      clipboardOutline,
      closeCircleOutline,
      constructOutline,
      createOutline,
      documentTextOutline,
      logoWhatsapp,
      printOutline,
      sendOutline,
      settingsOutline,
      shareSocialOutline,
      shieldCheckmarkOutline,
      trashOutline,
      walletOutline,
    });
  }

  protected listHref(): string {
    return this.kind() === 'quote' ? '/billing?tab=quotes' : '/billing';
  }

  protected editLink(): string[] {
    return ['/billing', this.kind() === 'invoice' ? 'invoices' : 'quotes', this.id(), 'edit'];
  }

  protected roundOffText(v: number): string {
    return `${v > 0 ? '+' : '−'} ${formatINR2(Math.abs(v))}`;
  }

  /* ---------- quotation ---------- */

  protected async setStatus(status: QuoteStatus): Promise<void> {
    const q = this.quote();
    if (!q || q.status === status) return;
    this.svc.setQuoteStatus(q, status);
    await this.ui.toast(`${q.quoteNo} marked ${QUOTE_STATUS[status].toLowerCase()}`);
  }

  /* ---------- payments ---------- */

  protected openPay(): void {
    const inv = this.invoice();
    if (!inv) return;
    this.pay = { ...this.pay, amount: this.svc.balance(inv), date: today() };
    this.showPay.set(true);
  }

  protected async receive(): Promise<void> {
    const inv = this.invoice();
    const amount = Number(this.pay.amount);
    if (!inv || !(amount > 0)) return this.ui.toast('Enter the amount received', 'danger');
    if (!this.pay.accountId) return this.ui.toast('Choose where the money went', 'danger');
    this.svc.receivePayment(inv, amount, this.pay.accountId, this.pay.date, this.pay.note.trim() || undefined);
    this.showPay.set(false);
    await this.ui.toast(`${formatINR2(amount)} received`);
  }

  protected async deletePayment(id: string): Promise<void> {
    if (
      await this.ui.confirm({
        header: 'Delete this payment?',
        message: 'The amount will show as due again.',
        okText: 'Delete',
        destructive: true,
      })
    ) {
      this.db.transactions.remove(id);
    }
  }

  /* ---------- delete ---------- */

  protected async remove(): Promise<void> {
    const d = this.doc();
    if (!d) return;
    const invoice = 'invoiceNo' in d;
    const ok = await this.ui.confirm({
      header: `Delete ${this.docNo()}?`,
      message: invoice
        ? 'Its payments are removed too and the customer’s balance changes. This cannot be undone.'
        : 'This cannot be undone.',
      okText: invoice ? 'Delete invoice' : 'Delete quotation',
      destructive: true,
    });
    if (!ok) return;
    const no = this.docNo();
    if (invoice) this.svc.removeInvoice(d.id);
    else this.svc.removeQuote(d.id);
    await this.ui.toast(`${no} deleted`, 'medium');
    await this.router.navigate(['/billing'], {
      queryParams: invoice ? {} : { tab: 'quotes' },
      replaceUrl: true,
    });
  }

  /* ---------- share ---------- */

  protected print(): void {
    window.print();
  }

  protected whatsapp(): void {
    const d = this.doc();
    if (!d) return;
    const phone = (this.customer()?.phone ?? '').replace(/\D/g, '');
    const to = phone.length === 10 ? `91${phone}` : phone;
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(this.svc.shareText(d))}`, '_blank', 'noopener');
  }

  protected async share(): Promise<void> {
    const d = this.doc();
    if (!d) return;
    const text = this.svc.shareText(d);
    if (navigator.share) {
      try {
        await navigator.share({ title: this.docNo(), text });
      } catch {
        /* user closed the share sheet */
      }
    } else {
      await navigator.clipboard.writeText(text);
      await this.ui.toast('Copied to clipboard');
    }
  }
}

const rupee = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });
const formatINR2 = (v: number) => rupee.format(v);
