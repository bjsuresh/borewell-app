import type { AmcContract } from '../models';

import { amcStatus, firstVisit, renewalDates, withVisit } from './amc.util';
import { addMonths, fyShort } from './date.util';

const contract = (over: Partial<AmcContract> = {}): AmcContract => ({
  id: 'c1',
  createdAt: '',
  updatedAt: '',
  contractNo: 'AMC/26-27/0001',
  customerId: 'p1',
  place: 'Kalikiri',
  coverage: 'Pump',
  startDate: '2026-04-01',
  endDate: '2027-03-31',
  frequency: 'quarterly',
  amount: 6000,
  nextVisit: '2026-07-01',
  visits: [],
  cancelled: false,
  ...over,
});

describe('AMC rules', () => {
  it('warns 30 days before the end and marks lapsed contracts expired', () => {
    expect(amcStatus(contract(), '2026-12-01')).toBe('active');
    expect(amcStatus(contract(), '2027-03-10')).toBe('expiring');
    expect(amcStatus(contract(), '2027-04-01')).toBe('expired');
    expect(amcStatus(contract({ cancelled: true }), '2026-12-01')).toBe('cancelled');
  });

  it('schedules the first visit one interval after the start', () => {
    expect(firstVisit('2026-04-01', 'quarterly', '2027-03-31')).toBe('2026-07-01');
    expect(firstVisit('2026-04-01', 'yearly', '2027-03-31')).toBeUndefined();
  });

  it('moves the next visit on from the due date, not the day it was done', () => {
    const patch = withVisit(contract(), '2026-07-09', 'job1');
    expect(patch.visits).toHaveLength(1);
    expect(patch.nextVisit).toBe('2026-10-01');
  });

  it('skips past due dates already gone and stops at the contract end', () => {
    expect(withVisit(contract(), '2026-11-15').nextVisit).toBe('2027-01-01');
    expect(withVisit(contract({ nextVisit: '2027-01-01' }), '2027-01-02').nextVisit).toBeUndefined();
  });

  it('logs a job visit only once', () => {
    const once = { ...contract(), ...withVisit(contract(), '2026-07-02', 'job1') } as AmcContract;
    expect(withVisit(once, '2026-07-03', 'job1')).toEqual({});
  });

  it('renews for the same length from the day after the end', () => {
    expect(renewalDates(contract())).toEqual({ startDate: '2027-04-01', endDate: '2028-03-31' });
  });
});

describe('date helpers', () => {
  it('clamps month arithmetic to the month end', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  });

  it('names the Indian financial year', () => {
    expect(fyShort('2026-04-01')).toBe('26-27');
    expect(fyShort('2027-03-31')).toBe('26-27');
    expect(fyShort('2027-04-01')).toBe('27-28');
  });
});
