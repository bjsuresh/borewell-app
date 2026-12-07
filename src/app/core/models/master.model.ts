import type { BaseEntity, ID, ISODate } from './base.model';

/* ---------- Vehicles ---------- */

/** Only rig vehicles drill (and count toward a plan); others support them. */
export type VehicleKind = 'rig' | 'compressor' | 'support';
export type VehicleStatus = 'active' | 'idle' | 'repair';

export interface Vehicle extends BaseEntity {
  name: string;
  regNo: string;
  kind: VehicleKind;
  make?: string;
  status: VehicleStatus;
  notes?: string;
}

/* ---------- People (CRM) ---------- */

/** customer: bore owner · agent: books points / supplies diesel · vendor: we buy from · partner: business partner */
export type PartyKind = 'customer' | 'agent' | 'vendor' | 'partner';

export interface Party extends BaseEntity {
  name: string;
  kind: PartyKind;
  phone?: string;
  place?: string;
  /** Positive: they owed us on day one. Negative: we owed them. */
  openingBalance: number;
  /** Customer's GSTIN, printed on tax invoices (business customers). */
  gstin?: string;
  notes?: string;
}

/* ---------- Team ---------- */

export type EmployeeRole = 'driller' | 'operator' | 'helper' | 'driver' | 'technician' | 'supervisor' | 'office';
export type PayType = 'monthly' | 'daily';

export interface Employee extends BaseEntity {
  name: string;
  phone?: string;
  role: EmployeeRole;
  /** What they can be sent to do, e.g. "Pump installation, Electrician". */
  skills?: string;
  vehicleId?: ID;
  payType: PayType;
  /** Monthly salary or daily wage, depending on payType. */
  rate: number;
  joinDate: ISODate;
  active: boolean;
}

export type AttendanceMark = 'P' | 'A' | 'H';

/** One record per day; the id is the date itself. */
export interface AttendanceDay extends BaseEntity {
  date: ISODate;
  marks: Record<ID, AttendanceMark>;
}
