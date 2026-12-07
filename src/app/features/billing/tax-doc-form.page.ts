import { ChangeDetectionStrategy, Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, closeCircleOutline, personAddOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { ID, Invoice, Job, Quotation, QuoteStatus, TaxLine } from '../../core/models';
import { AmcService } from '../../core/services/amc.service';
import { BillingService, type InvoiceDraft, type QuoteDraft } from '../../core/services/billing.service';
import { UiService } from '../../core/services/ui.service';
import { addDays, computeTax, interStateByGstin, lineTaxable, type TaxTotals, today } from '../../core/utils';
import { GST_RATES, QUOTE_STATUS, SERVICE_TYPE } from '../../shared/labels';

import { RupeePipe } from './rupee.pipe';

const NEW_CUSTOMER = '__new__';
/** GSTIN: state code, PAN, entity number, Z, check character. */
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

type Kind = 'invoice' | 'quote';

interface LineModel {
  description: string;
  hsn: string;
  qty: number | null;
  unit: string;
  rate: number | null;
  gstRate: number;
}

interface FormModel {
  customerId: ID;
  newCustomerName: string;
  newCustomerPhone: string;
  gstin: string;
  date: string;
  /** Due date (invoice) or valid-until date (quotation). */
  until: string;
  jobId: ID;
  interState: boolean;
  status: QuoteStatus;
  lines: LineModel[];
  notes: string;
  quotationId?: ID;
  amcId?: ID;
}

@Component({
  selector: 'app-tax-doc-form-page',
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
    IonFooter,
    IonButton,
    IonIcon,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonToggle,
    RupeePipe,
  ],
  templateUrl: './tax-doc-form.page.html',
  styles: `
    .new-customer {
      display: grid;
      grid-template-columns: auto 1fr 1fr;
      gap: 10px;
      align-items: center;
      padding: 12px;
      border-radius: 12px;
      background: var(--bt-tint-primary);
    }
    .new-customer > ion-icon {
      font-size: 22px;
      color: var(--ion-color-primary);
    }
    @media (max-width: 639px) {
      .new-customer {
        grid-template-columns: 1fr;
      }
      .new-customer > ion-icon {
        display: none;
      }
    }
    .summary h2 {
      margin: 0 0 12px;
      font-size: 16px;
      font-weight: 700;
    }
    .rates {
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px dashed var(--bt-border);
      font-size: 13px;
    }
    .gst-hint {
      margin: 0;
      font-size: 12px;
      color: var(--bt-text-3);
    }
    .gst-hint a {
      color: var(--ion-color-primary);
    }
    .from-note {
      margin: 0 0 14px;
      font-size: 13px;
      color: var(--bt-text-2);
    }
  `,
})
export class TaxDocFormPage implements OnInit {
  /** Route data: which document this form makes. */
  readonly kind = input.required<Kind>();
  /** `:id` on the edit routes. */
  readonly id = input<string>();
  /* Query params that pre-fill a new document. */
  readonly jobId = input<string>();
  readonly quoteId = input<string>();
  readonly amcId = input<string>();
  readonly customerId = input<string>();

  private readonly db = inject(DbService);
  private readonly svc = inject(BillingService);
  private readonly amc = inject(AmcService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly settings = this.db.settings;
  protected readonly NEW_CUSTOMER = NEW_CUSTOMER;
  protected readonly quoteStatus = QUOTE_STATUS;
  protected readonly isInvoice = computed(() => this.kind() === 'invoice');
  protected readonly customers = computed(() =>
    this.db.parties
      .all()
      .filter((p) => p.kind === 'customer')
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  protected readonly editing = signal<Invoice | Quotation | undefined>(undefined);
  /** Where a new document's lines came from, shown above the form. */
  protected readonly source = signal('');
  protected m!: FormModel;

  constructor() {
    addIcons({ add, closeCircleOutline, personAddOutline });
  }

  ngOnInit(): void {
    const existing = this.isInvoice() ? this.db.invoices.get(this.id()) : this.db.quotations.get(this.id());
    this.editing.set(existing);
    this.m = existing ? this.fromDoc(existing) : this.fresh();
  }

  /* ---------- initial model ---------- */

  private fromDoc(d: Invoice | Quotation): FormModel {
    return {
      ...this.blank(),
      customerId: d.customerId,
      gstin: this.db.parties.get(d.customerId)?.gstin ?? '',
      date: d.date,
      until: ('invoiceNo' in d ? d.dueDate : d.validUntil) ?? '',
      jobId: d.jobId ?? '',
      interState: d.interState,
      status: 'status' in d ? d.status : 'draft',
      lines: d.lines.map(toLineModel),
      notes: d.notes ?? '',
      quotationId: 'invoiceNo' in d ? d.quotationId : undefined,
      amcId: 'invoiceNo' in d ? d.amcId : undefined,
    };
  }

  private fresh(): FormModel {
    const m = this.blank();
    const invoice = this.isInvoice();

    const quote = invoice ? this.db.quotations.get(this.quoteId()) : undefined;
    const contract = invoice ? this.db.amc.get(this.amcId()) : undefined;
    const job = this.db.jobs.get(this.jobId());
    let draft: InvoiceDraft | undefined;

    if (quote) {
      draft = this.svc.invoiceFromQuote(quote);
      this.source.set(`Lines copied from quotation ${quote.quoteNo}.`);
    } else if (contract) {
      draft = this.amc.invoiceDraft(contract);
      this.source.set(`Contract value of AMC ${contract.contractNo}.`);
    } else if (job) {
      const accepted = invoice
        ? this.db.quotations.all().find((q) => q.jobId === job.id && q.status === 'accepted')
        : undefined;
      if (accepted) {
        draft = this.svc.invoiceFromQuote(accepted);
        this.source.set(`Lines copied from the accepted quotation ${accepted.quoteNo} for ${job.jobNo}.`);
      } else {
        m.customerId = job.customerId;
        m.jobId = job.id;
        m.lines = [this.jobLine(job)];
        this.source.set(`For job ${job.jobNo}.`);
      }
    } else if (this.customerId() && this.db.parties.get(this.customerId())) {
      m.customerId = this.customerId()!;
    }

    if (draft) {
      m.customerId = draft.customerId;
      m.jobId = draft.jobId ?? '';
      m.interState = draft.interState;
      m.lines = draft.lines.map(toLineModel);
      m.notes = draft.notes ?? '';
      m.quotationId = draft.quotationId;
      m.amcId = draft.amcId;
    }
    m.gstin = this.db.parties.get(m.customerId)?.gstin ?? '';
    if (!draft) m.interState = this.interStateFor(m.gstin) ?? m.interState;
    if (!m.lines.length) m.lines = [this.emptyLine()];
    return m;
  }

  private blank(): FormModel {
    const date = today();
    const s = this.db.settings();
    return {
      customerId: '',
      newCustomerName: '',
      newCustomerPhone: '',
      gstin: '',
      date,
      until: addDays(date, this.isInvoice() ? s.invoiceDueDays : 15),
      jobId: '',
      interState: false,
      status: 'draft',
      lines: [],
      notes: '',
    };
  }

  private jobLine(job: Job): LineModel {
    return {
      description: `${SERVICE_TYPE[job.serviceType]}${job.description ? ' — ' + job.description : ''}`,
      hsn: '',
      qty: 1,
      unit: '',
      rate: job.estimate || null,
      gstRate: this.db.settings().defaultGstRate,
    };
  }

  private emptyLine(): LineModel {
    return { description: '', hsn: '', qty: 1, unit: '', rate: null, gstRate: this.db.settings().defaultGstRate };
  }

  /* ---------- live figures ---------- */

  protected get totals(): TaxTotals {
    return computeTax(this.cleanLines(), this.m.interState);
  }

  /** The customer's jobs, for linking. */
  protected get customerJobs(): Job[] {
    return this.db.jobs
      .all()
      .filter((j) => j.customerId === this.m.customerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  protected get statusOptions(): QuoteStatus[] {
    return this.m.status === 'accepted' || this.m.status === 'declined'
      ? ['draft', 'sent', this.m.status]
      : ['draft', 'sent'];
  }

  protected lineAmount(l: LineModel): number {
    return lineTaxable({ qty: Number(l.qty) || 0, rate: Number(l.rate) || 0 });
  }

  protected rateOptions(l: LineModel): number[] {
    const r = Number(l.gstRate);
    return GST_RATES.includes(r) ? GST_RATES : [...GST_RATES, r].sort((a, b) => a - b);
  }

  /* ---------- reactions ---------- */

  protected onCustomer(id: ID): void {
    this.m.customerId = id;
    this.onGstin(this.db.parties.get(id)?.gstin ?? '');
    if (this.m.jobId && this.db.jobs.get(this.m.jobId)?.customerId !== id) this.m.jobId = '';
  }

  /** A full GSTIN settles CGST + SGST vs IGST against ours; the toggle can still override. */
  protected onGstin(gstin: string): void {
    this.m.gstin = gstin;
    this.m.interState = this.interStateFor(gstin) ?? this.m.interState;
  }

  private interStateFor(gstin: string): boolean | undefined {
    return interStateByGstin(this.db.settings().company.gstin, gstin);
  }

  protected addLine(): void {
    this.m.lines.push(this.emptyLine());
  }

  protected removeLine(i: number): void {
    this.m.lines.splice(i, 1);
    if (!this.m.lines.length) this.m.lines.push(this.emptyLine());
  }

  /* ---------- save ---------- */

  protected async save(): Promise<void> {
    const m = this.m;
    const gstin = m.gstin.trim().toUpperCase();
    if (gstin && !GSTIN.test(gstin))
      return this.ui.toast('GSTIN should be 15 characters, e.g. 37ABCDE1234F1Z5', 'danger');

    const lines = this.cleanLines();
    const priced = lines.filter((l) => l.qty * l.rate !== 0);
    if (!priced.length) return this.ui.toast('Add at least one line with a quantity and rate', 'danger');
    if (priced.some((l) => !l.description)) return this.ui.toast('Describe every line that has an amount', 'danger');

    let customerId = m.customerId;
    if (customerId === NEW_CUSTOMER) {
      if (!m.newCustomerName.trim()) return this.ui.toast('Enter the new customer’s name', 'danger');
      customerId = this.db.parties.add({
        name: m.newCustomerName.trim(),
        phone: m.newCustomerPhone.trim(),
        kind: 'customer',
        place: '',
        openingBalance: 0,
        gstin: gstin || undefined,
      }).id;
    } else if (!customerId) {
      return this.ui.toast('Choose a customer', 'danger');
    } else {
      const party = this.db.parties.get(customerId);
      if (party && (party.gstin ?? '') !== gstin) this.db.parties.update(customerId, { gstin: gstin || undefined });
    }

    const common = {
      customerId,
      jobId: m.jobId || undefined,
      date: m.date,
      lines,
      interState: m.interState,
      notes: m.notes.trim() || undefined,
    };
    const id = this.editing()?.id;

    let saved: Invoice | Quotation;
    let no: string;
    if (this.isInvoice()) {
      const draft: InvoiceDraft = {
        ...common,
        dueDate: m.until || undefined,
        quotationId: m.quotationId,
        amcId: m.amcId,
      };
      const inv = this.svc.saveInvoice(draft, id);
      saved = inv;
      no = inv.invoiceNo;
    } else {
      const draft: QuoteDraft = { ...common, validUntil: m.until || undefined, status: m.status };
      const q = this.svc.saveQuote(draft, id);
      saved = q;
      no = q.quoteNo;
    }

    await this.ui.toast(id ? `${no} updated` : `${no} saved`);
    await this.router.navigate(['/billing', this.isInvoice() ? 'invoices' : 'quotes', saved.id], { replaceUrl: true });
  }

  protected backHref(): string {
    const e = this.editing();
    const base = this.isInvoice() ? '/billing/invoices/' : '/billing/quotes/';
    if (e) return base + e.id;
    return this.isInvoice() ? '/billing' : '/billing?tab=quotes';
  }

  protected title(): string {
    const e = this.editing();
    if (e) return `Edit ${'invoiceNo' in e ? e.invoiceNo : e.quoteNo}`;
    return this.isInvoice() ? 'New tax invoice' : 'New quotation';
  }

  private cleanLines(): TaxLine[] {
    return this.m.lines
      .map((l) => ({
        description: l.description.trim(),
        hsn: l.hsn.trim() || undefined,
        qty: Number(l.qty) || 0,
        unit: l.unit.trim() || undefined,
        rate: Number(l.rate) || 0,
        gstRate: Number(l.gstRate) || 0,
      }))
      .filter((l) => l.description || l.qty * l.rate);
  }
}

function toLineModel(l: TaxLine): LineModel {
  return {
    description: l.description,
    hsn: l.hsn ?? '',
    qty: l.qty,
    unit: l.unit ?? '',
    rate: l.rate,
    gstRate: l.gstRate,
  };
}
