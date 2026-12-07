import { type Invoice, type Job, JOB_STAGES, type Quotation, type Transaction } from '../models';
import { computeTax } from '../utils';

import { buildSeed } from './seed';

describe('demo data', () => {
  const seed = buildSeed();
  const jobs = seed['jobs'] as Job[];
  const quotes = seed['quotations'] as Quotation[];
  const invoices = seed['invoices'] as Invoice[];
  const txns = seed['transactions'] as Transaction[];
  const paidOn = (id: string) =>
    txns.filter((t) => t.refType === 'invoice' && t.refId === id).reduce((s, t) => s + t.amount, 0);

  it('has a job in every stage', () => {
    for (const s of JOB_STAGES) expect(jobs.some((j) => j.stage === s)).toBe(true);
  });

  it('stores GST totals that match the lines', () => {
    for (const d of [...quotes, ...invoices]) {
      const t = computeTax(d.lines, d.interState);
      expect([d.taxable, d.cgst, d.sgst, d.igst, d.total]).toEqual([t.taxable, t.cgst, t.sgst, t.igst, t.total]);
    }
  });

  it('gives paid jobs fully paid invoices and keeps document numbers unique', () => {
    for (const j of jobs.filter((x) => x.stage === 'paid')) {
      const inv = invoices.filter((i) => i.jobId === j.id);
      expect(inv.length).toBe(1);
      expect(paidOn(inv[0].id)).toBe(inv[0].total);
    }
    const nos = [...jobs.map((j) => j.jobNo), ...quotes.map((q) => q.quoteNo), ...invoices.map((i) => i.invoiceNo)];
    expect(new Set(nos).size).toBe(nos.length);
  });

  it('keeps timelines in order and never in the future', () => {
    const now = new Date(Date.now() + 86_400_000).toISOString();
    for (const j of jobs) {
      const at = j.history.map((e) => e.at);
      expect([...at].sort()).toEqual(at);
      expect(at.every((a) => a <= now)).toBe(true);
    }
  });
});
