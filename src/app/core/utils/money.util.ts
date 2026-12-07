const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** ₹1,23,456 — Indian digit grouping. */
export const formatINR = (v: number | null | undefined): string => inr.format(Math.round(v ?? 0));

export const formatNumber = (v: number | null | undefined): string => num.format(v ?? 0);

/** ₹1.2 Cr / ₹4.5 L / ₹12.3 K, for tight tiles. */
export function formatINRCompact(v: number | null | undefined): string {
  const n = v ?? 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)} Cr`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)} L`;
  if (abs >= 1e3) return `${sign}₹${trim(abs / 1e3)} K`;
  return formatINR(n);
}

const trim = (v: number) => (v >= 100 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, ''));

export const round2 = (v: number): number => Math.round(v * 100) / 100;

export const sum = <T>(rows: readonly T[], pick: (r: T) => number): number =>
  rows.reduce((s, r) => s + (pick(r) || 0), 0);
