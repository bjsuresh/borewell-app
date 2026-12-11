import type { User } from './auth.ts';
import { isObject, type RecordData } from './collections.ts';
import type { Change } from './merge.ts';

/*
 * What a technician may see and change. The phone never receives prices, balances,
 * wages, bills, accounts or other people's jobs, so there is nothing there to find.
 */

const pick = (data: RecordData, keys: readonly string[]): RecordData =>
  Object.fromEntries(keys.filter((k) => data[k] !== undefined).map((k) => [k, data[k]]));

const STAMPS = ['id', 'createdAt', 'updatedAt'] as const;

const JOB_FIELDS = [
  ...STAMPS,
  'jobNo',
  'customerId',
  'serviceType',
  'stage',
  'priority',
  'place',
  'address',
  'description',
  // Labelled “Notes for the crew” on the job form.
  'notes',
  'scheduledDate',
  'technicianId',
  'vehicleId',
  'lat',
  'lng',
  'drilling',
  'waterTest',
  'completedOn',
  'history',
] as const;

/** Money fields are sent as 0: the app's pages expect a number there. */
export const technicianView = {
  jobs: (d: RecordData): RecordData => ({ ...pick(d, JOB_FIELDS), estimate: 0 }),
  parties: (d: RecordData): RecordData => ({
    ...pick(d, [...STAMPS, 'name', 'kind', 'phone', 'place']),
    openingBalance: 0,
  }),
  vehicles: (d: RecordData): RecordData => pick(d, [...STAMPS, 'name', 'regNo', 'kind', 'make', 'status']),
  employees: (d: RecordData): RecordData => ({
    ...pick(d, [...STAMPS, 'name', 'phone', 'role', 'skills', 'vehicleId', 'joinDate', 'active']),
    payType: 'monthly',
    rate: 0,
  }),
  settings: (d: RecordData): RecordData => ({
    company: pick(isObject(d['company']) ? d['company'] : {}, ['name', 'owner', 'phone', 'address', 'state']),
  }),
};

const SET = new Set(['stage', 'completedOn', 'lat', 'lng', 'drilling', 'waterTest', 'updatedAt']);
const UNSET = new Set(['completedOn', 'lat', 'lng', 'waterTest']);
const STAGES = new Set(['scheduled', 'in_progress', 'completed']);
const BILLED = new Set(['invoiced', 'paid']);

/** The part of a technician's change that may be applied, or the reason it may not. */
export function allowTechnician(
  user: User,
  change: Change,
  current: RecordData | null,
): { change: Change } | { reason: string } {
  if (change.c !== 'jobs') return { reason: 'Technicians can only update their jobs' };
  if (!current) return { reason: 'This job was deleted by the office' };
  if (current['technicianId'] !== user.employeeId) return { reason: 'This job is now with someone else' };
  if (change.op !== 'put' || change.create) return { reason: 'Only the office can add or delete jobs' };

  const set = { ...change.set };
  let unset = [...(change.unset ?? [])];
  const refused =
    Object.keys(set).some((k) => !SET.has(k)) ||
    unset.some((k) => !UNSET.has(k)) ||
    Object.keys(change.push ?? {}).some((k) => k !== 'history') ||
    Object.keys(change.merge ?? {}).length > 0;
  if (refused) return { reason: 'Only the office can change those job details' };

  if ('stage' in set && !STAGES.has(String(set['stage']))) return { reason: 'Only the office can set that stage' };
  // The office billed the job while this phone was offline: keep the billing stage, take the rest.
  if (BILLED.has(String(current['stage']))) {
    delete set['stage'];
    delete set['completedOn'];
    unset = unset.filter((k) => k !== 'completedOn');
  }
  return { change: { c: change.c, id: change.id, op: 'put', set, unset, push: change.push } };
}
