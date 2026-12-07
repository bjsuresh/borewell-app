import type { TaxLine } from '../models';

import { computeTax, gstStateCode, interStateByGstin } from './gst.util';

const line = (qty: number, rate: number, gstRate: number): TaxLine => ({ description: 'x', qty, rate, gstRate });

describe('computeTax', () => {
  it('splits intra-state GST into equal CGST and SGST', () => {
    const t = computeTax([line(1, 2800, 18)], false);
    expect(t.taxable).toBe(2800);
    expect(t.cgst).toBe(252);
    expect(t.sgst).toBe(252);
    expect(t.igst).toBe(0);
    expect(t.total).toBe(3304);
    expect(t.roundOff).toBe(0);
  });

  it('charges IGST whole across states', () => {
    const t = computeTax([line(1, 2800, 18)], true);
    expect(t.igst).toBe(504);
    expect(t.cgst + t.sgst).toBe(0);
    expect(t.total).toBe(3304);
  });

  it('works out tax per rate and keeps the halves equal', () => {
    const t = computeTax([line(320, 95, 18), line(1, 18999, 5), line(3, 0.35, 18)], false);
    // 18%: 30,400 + 1.05 = 30,401.05 → half 2,736.09 · 5%: 18,999 → half 474.98 (474.975 rounded)
    expect(t.byRate).toEqual([
      { gstRate: 5, taxable: 18999, tax: 949.96 },
      { gstRate: 18, taxable: 30401.05, tax: 5472.18 },
    ]);
    expect(t.cgst).toBe(t.sgst);
    expect(t.taxable).toBe(49400.05);
  });

  it('rounds the grand total to the rupee and shows the round-off', () => {
    const t = computeTax([line(1, 99.5, 18)], false);
    // 99.50 + 8.96 + 8.96 = 117.42 → 117
    expect(t.total).toBe(117);
    expect(t.roundOff).toBe(-0.42);
  });

  it('handles zero-rated lines and empty documents', () => {
    expect(computeTax([line(2, 500, 0)], false).total).toBe(1000);
    expect(computeTax([], false)).toMatchObject({ taxable: 0, tax: 0, total: 0, byRate: [] });
  });
});

describe('interStateByGstin', () => {
  it('compares the state codes of the two GSTINs', () => {
    expect(gstStateCode('37ABCDE1234F1Z5')).toBe('37');
    expect(interStateByGstin('37ABCDE1234F1Z5', '37PQRSX5678K1Z2')).toBe(false);
    expect(interStateByGstin('37ABCDE1234F1Z5', '36PQRSX5678K1Z2')).toBe(true);
  });

  it('gives no answer when either GSTIN is missing or malformed', () => {
    expect(interStateByGstin('', '36PQRSX5678K1Z2')).toBeUndefined();
    expect(interStateByGstin('37ABCDE1234F1Z5', undefined)).toBeUndefined();
    expect(interStateByGstin('37ABC', '36PQRSX5678K1Z2')).toBeUndefined();
  });
});
