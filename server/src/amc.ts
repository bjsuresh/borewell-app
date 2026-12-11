import { isObject, type RecordData } from './collections.ts';

/*
 * The same rule as the app's `amc.util.ts`: a technician's phone does not hold AMC
 * contracts, so the server logs the visit when they complete the job.
 */

const MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };

/** Same day `months` later, clamped to the end of the month. Plain calendar dates, no time zone. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** The contract with this job's visit logged and the next one moved on; null when it is already there. */
export function withVisit(contract: RecordData, date: string, jobId: string, note: string): RecordData | null {
  const visits = Array.isArray(contract['visits']) ? (contract['visits'] as unknown[]).filter(isObject) : [];
  if (visits.some((v) => v['jobId'] === jobId)) return null;
  const step = MONTHS[String(contract['frequency'])] ?? 12;
  let next = addMonths(String(contract['nextVisit'] ?? date), step);
  while (next <= date) next = addMonths(next, step);
  const { nextVisit: _old, ...rest } = contract;
  return {
    ...rest,
    visits: [...visits, { date, jobId, note }].sort((a, b) => (String(a['date']) < String(b['date']) ? -1 : 1)),
    ...(next <= String(contract['endDate']) ? { nextVisit: next } : {}),
  };
}
