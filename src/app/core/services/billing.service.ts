import { computed, inject, Injectable } from '@angular/core';

import { DbService } from '../data/db.service';
import type {
  ID,
  ISODate,
  Invoice,
  NewEntity,
  Quotation,
  QuoteStatus,
  TaxDocument,
  TaxLine,
  Transaction,
} from '../models';
import { addDays, computeTax, formatINR, round2, today } from '../utils';

import { JobService } from './job.service';

type Totals = 'taxable' | 'cgst' | 'sgst' | 'igst' | 'roundOff' | 'total';

/** What the forms submit; the service fills the number and the GST totals. */
export type QuoteDraft = Omit<NewEntity<Quotation>, 'quoteNo' | Totals>;
export type InvoiceDraft = Omit<NewEntity<Invoice>, 'invoiceNo' | Totals>;

export type InvoiceStatus = 'paid' | 'partial' | 'due' | 'overdue';

/**
 * GST quotations and tax invoices. Invoices sit in the customer's ledger like bills;
 * money received against one is a transaction with `refType: 'invoice'`.
 * Linked jobs move forward as documents progress: a quote moves the job to Quotation,
 * an accepted quote to Approved, an invoice to Invoiced, full payment to Paid.
 */
@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly db = inject(DbService);
  private readonly jobs = inject(JobService);

  readonly quotes = computed(() =>
    [...this.db.quotations.all()].sort((a, b) => b.date.localeCompare(a.date) || b.quoteNo.localeCompare(a.quoteNo)),
  );

  readonly invoices = computed(() =>
    [...this.db.invoices.all()].sort((a, b) => b.date.localeCompare(a.date) || b.invoiceNo.localeCompare(a.invoiceNo)),
  );

  readonly receivedByInvoice = computed(() => {
    const m = new Map<ID, number>();
    for (const t of this.db.transactions.all()) {
      if (t.kind === 'in' && t.refType === 'invoice' && t.refId) m.set(t.refId, (m.get(t.refId) ?? 0) + t.amount);
    }
    return m;
  });

  received(inv: Invoice): number {
    return this.receivedByInvoice().get(inv.id) ?? 0;
  }

  balance(inv: Invoice): number {
    return Math.max(0, round2(inv.total - this.received(inv)));
  }

  status(inv: Invoice, on: ISODate = today()): InvoiceStatus {
    const r = this.received(inv);
    if (r >= inv.total) return 'paid';
    if (inv.dueDate && inv.dueDate < on) return 'overdue';
    return r > 0 ? 'partial' : 'due';
  }

  readonly totalDue = computed(() => this.invoices().reduce((s, i) => s + this.balance(i), 0));
  readonly overdue = computed(() => this.invoices().filter((i) => this.status(i) === 'overdue'));

  /* ---------- quotations ---------- */

  saveQuote(draft: QuoteDraft, id?: ID): Quotation {
    const data = { ...draft, lines: cleanLines(draft.lines), ...totals(draft) };
    const q = id
      ? this.db.quotations.update(id, data)
      : this.db.quotations.add({ ...data, quoteNo: this.db.nextDocNo('quote', draft.date) });
    if (!id) this.jobs.advanceTo(q.jobId, 'quotation', `Quotation ${q.quoteNo} prepared`);
    if (q.status === 'accepted') this.jobs.advanceTo(q.jobId, 'approved', `Quotation ${q.quoteNo} accepted`);
    return q;
  }

  setQuoteStatus(q: Quotation, status: QuoteStatus): Quotation {
    const next = this.db.quotations.update(q.id, { status });
    if (status === 'accepted') this.jobs.advanceTo(q.jobId, 'approved', `Quotation ${q.quoteNo} accepted`);
    return next;
  }

  removeQuote(id: ID): void {
    this.db.quotations.remove(id);
  }

  /** Invoice draft carrying over a quotation's lines. */
  invoiceFromQuote(q: Quotation): InvoiceDraft {
    return {
      ...this.blankInvoice(q.customerId, q.jobId),
      quotationId: q.id,
      lines: q.lines.map((l) => ({ ...l })),
      interState: q.interState,
      notes: q.notes,
    };
  }

  blankInvoice(customerId: ID, jobId?: ID): InvoiceDraft {
    const date = today();
    return {
      customerId,
      jobId,
      date,
      dueDate: addDays(date, this.db.settings().invoiceDueDays),
      lines: [],
      interState: false,
    };
  }

  /* ---------- invoices ---------- */

  saveInvoice(draft: InvoiceDraft, id?: ID): Invoice {
    const data = { ...draft, lines: cleanLines(draft.lines), ...totals(draft) };
    const inv = id
      ? this.db.invoices.update(id, data)
      : this.db.invoices.add({ ...data, invoiceNo: this.db.nextDocNo('invoice', draft.date) });
    if (!id) {
      this.jobs.advanceTo(inv.jobId, 'invoiced', `Invoice ${inv.invoiceNo} raised`);
      if (inv.quotationId) {
        const q = this.db.quotations.get(inv.quotationId);
        if (q && q.status !== 'accepted') this.db.quotations.update(q.id, { status: 'accepted' });
      }
    }
    this.settleJob(inv);
    return inv;
  }

  receivePayment(inv: Invoice, amount: number, accountId: ID, date: ISODate, note?: string): void {
    if (!(amount > 0)) return;
    this.db.transactions.add({
      date,
      kind: 'in',
      amount: round2(amount),
      accountId,
      category: 'Invoice receipt',
      partyId: inv.customerId,
      refType: 'invoice',
      refId: inv.id,
      note: note || inv.invoiceNo,
    });
    this.settleJob(inv);
  }

  payments(invId: ID): Transaction[] {
    return this.db.transactions
      .all()
      .filter((t) => t.kind === 'in' && t.refType === 'invoice' && t.refId === invId)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  removeInvoice(id: ID): void {
    this.db.transactions.removeWhere((t) => t.refType === 'invoice' && t.refId === id);
    this.db.invoices.remove(id);
  }

  /* ---------- sharing ---------- */

  /** Plain-text summary for WhatsApp / SMS. */
  shareText(doc: Quotation | Invoice): string {
    const c = this.db.settings().company;
    const customer = this.db.parties.get(doc.customerId);
    const isInvoice = 'invoiceNo' in doc;
    const no = isInvoice ? doc.invoiceNo : doc.quoteNo;
    const tax = doc.igst ? `IGST: ${formatINR(doc.igst)}` : `CGST + SGST: ${formatINR(doc.cgst + doc.sgst)}`;
    const lines = [
      `*${c.name}*`,
      `${isInvoice ? 'Tax invoice' : 'Quotation'} ${no} · ${doc.date}`,
      customer ? `To: ${customer.name}` : '',
      '',
      ...doc.lines.map((l) => `• ${l.description} — ${l.qty} × ${formatINR(l.rate)}`),
      '',
      `Taxable value: ${formatINR(doc.taxable)}`,
      tax,
      `*Total: ${formatINR(doc.total)}*`,
    ];
    if (isInvoice) {
      lines.push(`Balance due: ${formatINR(this.balance(doc))}`);
      if (doc.dueDate) lines.push(`Due by ${doc.dueDate}`);
      if (c.upiId) lines.push(`Pay by UPI: ${c.upiId}`);
    } else if (doc.validUntil) {
      lines.push(`Valid until ${doc.validUntil}`);
    }
    return lines.filter((l, i, a) => l || a[i - 1]).join('\n');
  }

  /** `upi://pay` link for the QR on an invoice; empty when no UPI ID is set. */
  upiLink(inv: Invoice): string {
    const c = this.db.settings().company;
    const due = this.balance(inv);
    if (!c.upiId || due <= 0) return '';
    const q = new URLSearchParams({ pa: c.upiId, pn: c.name, am: due.toFixed(2), cu: 'INR', tn: inv.invoiceNo });
    return `upi://pay?${q.toString()}`;
  }

  private settleJob(inv: Invoice): void {
    if (inv.jobId && this.balance(inv) <= 0 && inv.total > 0) {
      this.jobs.advanceTo(inv.jobId, 'paid', `Invoice ${inv.invoiceNo} paid in full`);
    }
  }
}

function cleanLines(lines: TaxLine[]): TaxLine[] {
  return lines
    .filter((l) => l.description.trim() || Number(l.qty) * Number(l.rate))
    .map((l) => ({
      description: l.description.trim(),
      hsn: l.hsn?.trim() || undefined,
      qty: Number(l.qty) || 0,
      unit: l.unit?.trim() || undefined,
      rate: Number(l.rate) || 0,
      gstRate: Number(l.gstRate) || 0,
    }));
}

function totals(doc: Pick<TaxDocument, 'lines' | 'interState'>): Pick<TaxDocument, Totals> {
  const t = computeTax(cleanLines(doc.lines), doc.interState);
  return { taxable: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: t.igst, roundOff: t.roundOff, total: t.total };
}
