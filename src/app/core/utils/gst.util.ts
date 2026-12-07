import type { TaxLine } from '../models';

import { round2 } from './money.util';

export interface RateSlab {
  gstRate: number;
  taxable: number;
  tax: number;
}

export interface TaxTotals {
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  /** cgst + sgst + igst */
  tax: number;
  /** Paise added or dropped to reach a whole-rupee total. */
  roundOff: number;
  total: number;
  /** Taxable value and tax per GST rate, for the tax summary on the invoice and the GST report. */
  byRate: RateSlab[];
}

export const lineTaxable = (l: Pick<TaxLine, 'qty' | 'rate'>): number =>
  round2((Number(l.qty) || 0) * (Number(l.rate) || 0));

/**
 * GST for a quotation or invoice. Tax is worked out per rate on the taxable value of
 * that rate. Within a state it splits into equal CGST and SGST halves (each rounded to
 * paise, so the two always match); across states it is charged whole as IGST.
 * The grand total is rounded to the rupee and the difference shown as round-off.
 */
export function computeTax(lines: readonly TaxLine[], interState: boolean): TaxTotals {
  const byRateMap = new Map<number, number>();
  for (const l of lines) {
    const rate = Number(l.gstRate) || 0;
    byRateMap.set(rate, round2((byRateMap.get(rate) ?? 0) + lineTaxable(l)));
  }

  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  const byRate: RateSlab[] = [];
  for (const [gstRate, taxable] of [...byRateMap].sort(([a], [b]) => a - b)) {
    let tax: number;
    if (interState) {
      tax = round2((taxable * gstRate) / 100);
      igst += tax;
    } else {
      const half = round2((taxable * gstRate) / 200);
      tax = round2(half * 2);
      cgst += half;
      sgst += half;
    }
    byRate.push({ gstRate, taxable, tax });
  }

  const taxable = round2([...byRateMap.values()].reduce((s, v) => s + v, 0));
  cgst = round2(cgst);
  sgst = round2(sgst);
  igst = round2(igst);
  const tax = round2(cgst + sgst + igst);
  const exact = round2(taxable + tax);
  const total = Math.round(exact);
  return { taxable, cgst, sgst, igst, tax, roundOff: round2(total - exact), total, byRate };
}

/** The two-digit state code a GSTIN starts with (e.g. "37" for Andhra Pradesh), or '' if it has none. */
export const gstStateCode = (gstin: string | undefined): string => {
  const m = /^(\d{2})[A-Z0-9]{13}$/i.exec((gstin ?? '').trim());
  return m ? m[1] : '';
};

/**
 * Place-of-supply test from the two GSTINs: true when the states differ (IGST),
 * false when they match (CGST + SGST), undefined when either GSTIN is missing.
 */
export function interStateByGstin(ours: string | undefined, theirs: string | undefined): boolean | undefined {
  const a = gstStateCode(ours);
  const b = gstStateCode(theirs);
  return a && b ? a !== b : undefined;
}
