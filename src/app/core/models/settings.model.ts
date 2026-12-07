import type { ChargeLine, StepSlab } from './operations.model';

export type ThemePref = 'system' | 'light' | 'dark';

export interface CompanyProfile {
  name: string;
  owner: string;
  phone: string;
  address: string;
  gstin: string;
  /** State of registration; decides CGST + SGST vs IGST. */
  state: string;
  /** UPI ID (VPA) printed as a pay QR on invoices. Leave empty to hide the QR. */
  upiId: string;
  bankName: string;
  bankAccount: string;
  ifsc: string;
}

/** Documents numbered PREFIX/FY/0001, e.g. INV/26-27/0001. */
export type DocKind = 'job' | 'quote' | 'invoice' | 'amc';

export interface AppSettings {
  company: CompanyProfile;
  billPrefix: string;
  nextBillNo: number;
  nextOrderNo: number;
  /** Default step-rate table for 6.5" bores. */
  stepRates: StepSlab[];
  /** Casing lines offered in the bill form, with their default rate per foot. */
  casingPresets: ChargeLine[];
  extraPresets: string[];
  defaultDieselRate: number;
  incomeCategories: string[];
  expenseCategories: string[];
  theme: ThemePref;
  docPrefixes: Record<DocKind, string>;
  /** Last number used, keyed `kind:FY`, e.g. `invoice:26-27`. Numbering restarts each financial year. */
  docCounters: Record<string, number>;
  /** GST percent for new quotation and invoice lines. */
  defaultGstRate: number;
  /** Days from invoice date to due date. */
  invoiceDueDays: number;
  /** Printed at the foot of quotations and invoices. */
  invoiceTerms: string;
}
