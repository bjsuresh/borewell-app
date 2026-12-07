import type { StepSlab } from '../models';

import { computeBill, stepRateBreakdown } from './bill-calc.util';

const slabs: StepSlab[] = [
  { from: 0, to: 300, rate: 90 },
  { from: 300, to: 400, rate: 100 },
  { from: 400, to: 500, rate: 110 },
];

describe('stepRateBreakdown', () => {
  it('charges each slab only for the feet inside it', () => {
    const r = stepRateBreakdown(450, slabs);
    expect(r.rows.map((x) => x.feet)).toEqual([300, 100, 50]);
    expect(r.total).toBe(300 * 90 + 100 * 100 + 50 * 110); // 42,500
  });

  it('stays inside the first slab for shallow bores', () => {
    expect(stepRateBreakdown(120, slabs).total).toBe(120 * 90);
  });

  it('continues at the last rate beyond the table', () => {
    const r = stepRateBreakdown(560, slabs);
    expect(r.rows.at(-1)).toMatchObject({ from: 500, to: 560, feet: 60, rate: 110 });
    expect(r.total).toBe(27000 + 10000 + 11000 + 60 * 110);
  });

  it('does not depend on slab order', () => {
    expect(stepRateBreakdown(450, [...slabs].reverse()).total).toBe(42500);
  });

  it('is zero for zero depth', () => {
    expect(stepRateBreakdown(0, slabs)).toEqual({ rows: [], total: 0 });
  });
});

describe('computeBill', () => {
  it('adds casing and extras, then deducts agent diesel and discount', () => {
    const a = computeBill({
      depthFt: 450,
      slabs,
      casing: [{ label: '7" PVC', qty: 60, rate: 380 }],
      extras: [{ label: 'Transport', qty: 1, rate: 1500 }],
      agentFuelLitres: 100,
      agentFuelRate: 94.5,
      discount: 500,
    });
    expect(a.drillingAmount).toBe(42500);
    expect(a.casingAmount).toBe(22800);
    expect(a.extrasAmount).toBe(1500);
    expect(a.agentFuelAmount).toBe(9450);
    expect(a.total).toBe(42500 + 22800 + 1500 - 9450 - 500);
  });

  it('never goes below zero', () => {
    expect(
      computeBill({ depthFt: 10, slabs, casing: [], extras: [], agentFuelLitres: 500, agentFuelRate: 100, discount: 0 })
        .total,
    ).toBe(0);
  });
});
