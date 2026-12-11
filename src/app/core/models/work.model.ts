import type { BaseEntity, ID, ISODate } from './base.model';

/* ---------- Jobs ---------- */

/** The eight steps every job moves through, in this order. */
export const JOB_STAGES = [
  'inquiry',
  'quotation',
  'approved',
  'scheduled',
  'in_progress',
  'completed',
  'invoiced',
  'paid',
] as const;

export type JobStage = (typeof JOB_STAGES)[number];

export type ServiceType =
  'drilling' | 'flushing' | 'pump_install' | 'pump_repair' | 'motor_rewind' | 'pipe_work' | 'amc_visit' | 'other';

export type JobPriority = 'normal' | 'high' | 'urgent';

/** One band of the bore, top to bottom, as the driller logs it. */
export interface DrillingLayer {
  fromFt: number;
  toFt: number;
  /** Soil or rock met in this band, e.g. "Red soil", "Hard rock". */
  formation: string;
  /** Casing put in this band, e.g. 7" PVC. */
  casing?: string;
  /** Water struck in this band, gallons per hour. */
  yieldGph?: number;
}

export interface WaterTest {
  date: ISODate;
  /** Total dissolved solids, ppm. */
  tds?: number;
  ph?: number;
  /** Total hardness, ppm. */
  hardness?: number;
  remarks?: string;
}

export type JobEventKind = 'created' | 'stage' | 'assigned' | 'scheduled' | 'checkin' | 'note';

/** One line of the job's timeline. */
export interface JobEvent {
  /** ISO timestamp. */
  at: string;
  kind: JobEventKind;
  text: string;
  /** Who did it; filled in when the company works on a server. */
  by?: string;
  stage?: JobStage;
  lat?: number;
  lng?: number;
}

export interface Job extends BaseEntity {
  jobNo: string;
  customerId: ID;
  serviceType: ServiceType;
  stage: JobStage;
  priority: JobPriority;
  /** Village or town. */
  place: string;
  address?: string;
  /** What the customer asked for. */
  description?: string;
  scheduledDate?: ISODate;
  /** Employee sent to do the work. */
  technicianId?: ID;
  /** Rig, for drilling work. */
  vehicleId?: ID;
  /** Site pin. */
  lat?: number;
  lng?: number;
  /** Expected value before a quotation or invoice exists. */
  estimate: number;
  /** Office notes. */
  notes?: string;
  drilling: DrillingLayer[];
  waterTest?: WaterTest;
  /** Point slip raised for this job (drilling billed by step rate). */
  billId?: ID;
  /** AMC contract this visit belongs to. */
  amcId?: ID;
  completedOn?: ISODate;
  history: JobEvent[];
}

/* ---------- GST quotations & invoices ---------- */

export interface TaxLine {
  description: string;
  /** HSN (goods) or SAC (services) code. */
  hsn?: string;
  qty: number;
  unit?: string;
  /** Price per unit before GST. */
  rate: number;
  /** GST percent, e.g. 18. */
  gstRate: number;
}

/** Fields shared by quotations and invoices. */
export interface TaxDocument extends BaseEntity {
  customerId: ID;
  jobId?: ID;
  date: ISODate;
  lines: TaxLine[];
  /** Customer in another state: IGST instead of CGST + SGST. */
  interState: boolean;
  notes?: string;
  /* Totals are stored for lists and reports; BillingService keeps them in step with the lines. */
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
}

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'declined';

export interface Quotation extends TaxDocument {
  quoteNo: string;
  validUntil?: ISODate;
  status: QuoteStatus;
}

export interface Invoice extends TaxDocument {
  invoiceNo: string;
  dueDate?: ISODate;
  quotationId?: ID;
  amcId?: ID;
}

/* ---------- AMC (annual maintenance contracts) ---------- */

export type AmcFrequency = 'monthly' | 'quarterly' | 'half_yearly' | 'yearly';

export interface AmcVisit {
  date: ISODate;
  /** Job that carried out the visit, when one was scheduled. */
  jobId?: ID;
  note?: string;
}

export interface AmcContract extends BaseEntity {
  contractNo: string;
  customerId: ID;
  place: string;
  /** What is covered, e.g. "5 HP submersible pump and borewell". */
  coverage: string;
  startDate: ISODate;
  endDate: ISODate;
  frequency: AmcFrequency;
  /** Contract value for the whole period. */
  amount: number;
  /** Next service visit; empty when no visit is left inside the contract. */
  nextVisit?: ISODate;
  visits: AmcVisit[];
  cancelled: boolean;
  /** The contract this one renewed. */
  renewedFromId?: ID;
  notes?: string;
}
