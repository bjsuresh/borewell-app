import type { Bill, ChargeLine, StepSlab } from '../models';

import { sum } from './money.util';

export interface SlabRow extends StepSlab {
  feet: number;
  amount: number;
}

/**
 * Step-rate drilling charge: each slab bills only the feet that fall inside it.
 * Depth beyond the last slab continues at the last slab's rate.
 *
 * e.g. 0–300 @ ₹90, 300–400 @ ₹100 and a 350 ft bore → 300×90 + 50×100 = ₹32,000.
 */
export interface StepBreakdown {
  rows: SlabRow[];
  total: number;
}

export function stepRateBreakdown(depthFt: number, slabs: readonly StepSlab[]): StepBreakdown {
  const sorted = [...slabs].sort((a, b) => a.from - b.from);
  const rows: SlabRow[] = [];
  for (const s of sorted) {
    const feet = Math.max(0, Math.min(depthFt, s.to) - s.from);
    if (feet > 0) rows.push({ ...s, feet, amount: feet * s.rate });
  }
  const last = sorted.at(-1);
  if (last && depthFt > last.to) {
    const feet = depthFt - last.to;
    rows.push({ from: last.to, to: depthFt, rate: last.rate, feet, amount: feet * last.rate });
  }
  return { rows, total: sum(rows, (r) => r.amount) };
}

export const lineAmount = (l: ChargeLine): number => (l.qty || 0) * (l.rate || 0);
export const linesTotal = (lines: readonly ChargeLine[]): number => sum(lines, lineAmount);

export type BillAmounts = Pick<Bill, 'drillingAmount' | 'total'> & {
  casingAmount: number;
  extrasAmount: number;
  agentFuelAmount: number;
  gross: number;
};

/** The single source of truth for a bill's money. */
export function computeBill(
  b: Pick<Bill, 'depthFt' | 'slabs' | 'casing' | 'extras' | 'agentFuelLitres' | 'agentFuelRate' | 'discount'>,
): BillAmounts {
  const drillingAmount = stepRateBreakdown(b.depthFt || 0, b.slabs).total;
  const casingAmount = linesTotal(b.casing);
  const extrasAmount = linesTotal(b.extras);
  const agentFuelAmount = (b.agentFuelLitres || 0) * (b.agentFuelRate || 0);
  const gross = drillingAmount + casingAmount + extrasAmount;
  const total = Math.max(0, Math.round(gross - agentFuelAmount - (b.discount || 0)));
  return { drillingAmount, casingAmount, extrasAmount, agentFuelAmount, gross, total };
}
