import type { Role } from '../core/cloud/workspace';
import type {
  AccountKind,
  AmcFrequency,
  BoreType,
  EmployeeRole,
  ItemCategory,
  JobPriority,
  JobStage,
  OrderStatus,
  PartyKind,
  QuoteStatus,
  ServiceType,
  StockTxnKind,
  VehicleKind,
  VehicleStatus,
} from '../core/models';
import type { BillStatus } from '../core/services/bill.service';
import type { InvoiceStatus } from '../core/services/billing.service';
import type { AmcStatus } from '../core/utils/amc.util';

export { JOB_STAGE_TEXT as JOB_STAGE } from '../core/services/job.service';

/** Display text for stored codes, in one place so wording stays consistent. */

export const BORE_TYPE: Record<BoreType, string> = {
  new: 'New bore',
  reboring: 'Re-boring',
  deepening: 'Deepening',
  flushing: 'Flushing',
};

export const PARTY_KIND: Record<PartyKind, string> = {
  customer: 'Customer',
  agent: 'Agent',
  vendor: 'Vendor',
  partner: 'Partner',
};

export const VEHICLE_KIND: Record<VehicleKind, string> = {
  rig: 'Drilling rig',
  compressor: 'Compressor',
  support: 'Support vehicle',
};

export const VEHICLE_STATUS: Record<VehicleStatus, string> = {
  active: 'Working',
  idle: 'Idle',
  repair: 'In repair',
};

export const EMPLOYEE_ROLE: Record<EmployeeRole, string> = {
  driller: 'Driller',
  operator: 'Operator',
  helper: 'Helper',
  driver: 'Driver',
  technician: 'Technician',
  supervisor: 'Supervisor',
  office: 'Office',
};

/** What a sign-in may do. */
export const ROLE: Record<Role, string> = {
  owner: 'Owner',
  office: 'Office',
  technician: 'Technician',
};

export const ITEM_CATEGORY: Record<ItemCategory, string> = {
  bit: 'Bits',
  hammer: 'Hammers',
  rod: 'Drill rods',
  casing: 'Casing pipes',
  spare: 'Spares',
  oil: 'Oils & lubricants',
  other: 'Other',
};

export const ACCOUNT_KIND: Record<AccountKind, string> = {
  cash: 'Cash',
  bank: 'Bank',
  upi: 'UPI / wallet',
};

export const ORDER_STATUS: Record<OrderStatus, string> = {
  draft: 'Draft',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const STOCK_TXN_KIND: Record<StockTxnKind, string> = {
  in: 'Stock in',
  out: 'Stock out',
  transfer: 'Transfer',
  adjust: 'Adjustment',
};

export const BILL_STATUS: Record<BillStatus, string> = {
  paid: 'Paid',
  partial: 'Part paid',
  due: 'Due',
};

/** Tone classes defined in theme/ui.scss (`.tag--success` etc.). */
export const BILL_STATUS_TONE: Record<BillStatus, string> = {
  paid: 'success',
  partial: 'warning',
  due: 'danger',
};

/* ---------- Jobs ---------- */

export const SERVICE_TYPE: Record<ServiceType, string> = {
  drilling: 'Borewell drilling',
  flushing: 'Flushing / re-boring',
  pump_install: 'Pump installation',
  pump_repair: 'Pump repair',
  motor_rewind: 'Motor rewinding',
  pipe_work: 'Pipe work',
  amc_visit: 'AMC visit',
  other: 'Other service',
};

/** Ionicon per service type, for cards and rows. */
export const SERVICE_ICON: Record<ServiceType, string> = {
  drilling: 'arrow-down-circle-outline',
  flushing: 'water-outline',
  pump_install: 'construct-outline',
  pump_repair: 'build-outline',
  motor_rewind: 'sync-outline',
  pipe_work: 'git-merge-outline',
  amc_visit: 'shield-checkmark-outline',
  other: 'ellipsis-horizontal-circle-outline',
};

/** Tag tone per stage (tone classes in theme/ui.scss). */
export const JOB_STAGE_TONE: Record<JobStage, string> = {
  inquiry: 'neutral',
  quotation: 'accent',
  approved: 'primary',
  scheduled: 'primary',
  in_progress: 'warning',
  completed: 'success',
  invoiced: 'accent',
  paid: 'success',
};

/**
 * One distinct colour per stage for map pins and the stage legend. Ordered so
 * neighbouring stages differ in hue; readable on light and dark map tiles.
 */
export const JOB_STAGE_COLOR: Record<JobStage, string> = {
  inquiry: '#7c8a99',
  quotation: '#d59500',
  approved: '#257de0',
  scheduled: '#7a5af5',
  in_progress: '#f47230',
  completed: '#00a383',
  invoiced: '#c2185b',
  paid: '#1d8a4c',
};

export const JOB_PRIORITY: Record<JobPriority, string> = {
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export const JOB_PRIORITY_TONE: Record<JobPriority, string> = {
  normal: 'neutral',
  high: 'warning',
  urgent: 'danger',
};

/** Formations offered in the drilling log (free text is allowed too). */
export const FORMATIONS = [
  'Top soil',
  'Red soil',
  'Black cotton soil',
  'Clay',
  'Sand',
  'Gravel',
  'Weathered rock',
  'Soft rock',
  'Hard rock',
  'Fractured rock',
  'Granite',
  'Charnockite',
];

export const CASINGS = ['7" PVC', '10" PVC', '7" MS', '6.5" MS'];

/* ---------- GST documents ---------- */

/** GST slabs offered on quotation and invoice lines. */
export const GST_RATES = [0, 5, 18];

export const QUOTE_STATUS: Record<QuoteStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  accepted: 'Accepted',
  declined: 'Declined',
};

export const QUOTE_STATUS_TONE: Record<QuoteStatus, string> = {
  draft: 'neutral',
  sent: 'accent',
  accepted: 'success',
  declined: 'danger',
};

export const INVOICE_STATUS: Record<InvoiceStatus, string> = {
  paid: 'Paid',
  partial: 'Part paid',
  due: 'Due',
  overdue: 'Overdue',
};

export const INVOICE_STATUS_TONE: Record<InvoiceStatus, string> = {
  paid: 'success',
  partial: 'warning',
  due: 'accent',
  overdue: 'danger',
};

/* ---------- AMC ---------- */

export const AMC_FREQUENCY: Record<AmcFrequency, string> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  half_yearly: 'Half-yearly',
  yearly: 'Yearly',
};

export const AMC_STATUS: Record<AmcStatus, string> = {
  active: 'Active',
  expiring: 'Expiring soon',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

export const AMC_STATUS_TONE: Record<AmcStatus, string> = {
  active: 'success',
  expiring: 'warning',
  expired: 'danger',
  cancelled: 'neutral',
};

export const entries = <K extends string>(rec: Record<K, string>): [K, string][] =>
  Object.entries(rec) as [K, string][];
