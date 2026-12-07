import type { AmcContract, AmcFrequency, ID, ISODate } from '../models';

import { addDays, addMonths, daysBetween, today } from './date.util';

export const AMC_MONTHS: Record<AmcFrequency, number> = {
  monthly: 1,
  quarterly: 3,
  half_yearly: 6,
  yearly: 12,
};

export type AmcStatus = 'active' | 'expiring' | 'expired' | 'cancelled';

/** Days of notice before a contract ends. */
export const AMC_WARN_DAYS = 30;

export function amcStatus(c: AmcContract, on: ISODate = today()): AmcStatus {
  if (c.cancelled) return 'cancelled';
  const left = daysBetween(on, c.endDate);
  if (left < 0) return 'expired';
  return left <= AMC_WARN_DAYS ? 'expiring' : 'active';
}

export const amcDaysLeft = (c: AmcContract, on: ISODate = today()): number => daysBetween(on, c.endDate);

/** First visit date: one interval after the start. */
export function firstVisit(startDate: ISODate, frequency: AmcFrequency, endDate: ISODate): ISODate | undefined {
  const d = addMonths(startDate, AMC_MONTHS[frequency]);
  return d <= endDate ? d : undefined;
}

/**
 * The contract after a visit on `date`: the visit is logged and the next one moves
 * one interval on from the visit that was due (not from the day it was done, so a
 * late visit does not push the whole schedule back). Empty when it would fall after the end.
 */
export function withVisit(c: AmcContract, date: ISODate, jobId?: ID, note?: string): Partial<AmcContract> {
  if (jobId && c.visits.some((v) => v.jobId === jobId)) return {};
  const visits = [...c.visits, { date, jobId, note }].sort((a, b) => a.date.localeCompare(b.date));
  const step = AMC_MONTHS[c.frequency];
  let next = addMonths(c.nextVisit ?? date, step);
  while (next <= date) next = addMonths(next, step);
  return { visits, nextVisit: next <= c.endDate ? next : undefined };
}

/** Dates for a renewal: same length, starting the day after the old contract ends. */
export function renewalDates(c: AmcContract): { startDate: ISODate; endDate: ISODate } {
  const months = Math.max(1, Math.round(daysBetween(c.startDate, addDays(c.endDate, 1)) / 30.44));
  const startDate = addDays(c.endDate, 1);
  return { startDate, endDate: addDays(addMonths(startDate, months), -1) };
}
