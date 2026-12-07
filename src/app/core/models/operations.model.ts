import type { BaseEntity, ID, ISODate } from './base.model';

/* ---------- Billing (bore point) ---------- */

/** A step-rate slab: every foot between `from` and `to` is charged `rate`. */
export interface StepSlab {
  from: number;
  to: number;
  rate: number;
}

export interface ChargeLine {
  label: string;
  qty: number;
  rate: number;
}

export interface StockUse {
  itemId: ID;
  qty: number;
}

export type BoreType = 'new' | 'reboring' | 'deepening' | 'flushing';
export type BillTo = 'customer' | 'agent';

export interface Bill extends BaseEntity {
  billNo: string;
  date: ISODate;
  vehicleId: ID;
  customerId: ID;
  agentId?: ID;
  /** Who owes the bill amount. Usually the agent when an agent booked the point. */
  billTo: BillTo;
  place: string;
  boreType: BoreType;
  /** Bore diameter in inches (e.g. 6.5). */
  diameter: number;
  depthFt: number;
  /** Snapshot of the step-rate table used, so later rate changes don't alter old bills. */
  slabs: StepSlab[];
  casing: ChargeLine[];
  extras: ChargeLine[];
  /** Diesel the agent supplied for this point; its value is deducted from the bill. */
  agentFuelLitres: number;
  agentFuelRate: number;
  discount: number;
  /** Commission owed to the agent when the bill is to the customer. */
  agentCommission: number;
  /** Water yield observed, e.g. "2 inch". */
  waterYield?: string;
  stockUsed: StockUse[];
  notes?: string;
  /* Totals are stored for fast lists and reports; BillService keeps them in step. */
  drillingAmount: number;
  total: number;
}

/* ---------- Fuel ---------- */

export type FuelSource = 'company' | 'agent';

export interface FuelEntry extends BaseEntity {
  date: ISODate;
  vehicleId: ID;
  source: FuelSource;
  litres: number;
  rate: number;
  amount: number;
  /** Company fuel: the bunk. */
  vendorId?: ID;
  /** Agent fuel: who supplied it. */
  agentId?: ID;
  /** Set when the entry was created from a bill (agent diesel for that point). */
  billId?: ID;
  /** Company fuel paid at once from this account; empty means bought on credit. */
  paidFromAccountId?: ID;
  /** Odometer km or engine hours, whichever the crew records. */
  meter?: number;
  notes?: string;
}
