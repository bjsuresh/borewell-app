/**
 * What the server knows about each kind of record: the fields that must be there and
 * their types, which field carries the document number, and which fields are merged
 * item by item instead of being replaced. Optional fields are passed through as they are.
 */

type FieldType = 'string' | 'number' | 'date' | 'boolean' | 'array' | 'object';

export interface CollectionSpec {
  required: Record<string, FieldType>;
  /** Checked only when present. */
  optional?: Record<string, FieldType>;
  /** Unique per company; a clash gets the next free number. */
  numberField?: string;
  /** Append-only lists, kept in order of this item field. */
  lists?: Record<string, string>;
  /** Objects merged key by key. */
  maps?: readonly string[];
}

const taxDoc = {
  customerId: 'string',
  date: 'date',
  lines: 'array',
  taxable: 'number',
  cgst: 'number',
  sgst: 'number',
  igst: 'number',
  total: 'number',
} as const;

export const COLLECTIONS: Record<string, CollectionSpec> = {
  vehicles: { required: { name: 'string', kind: 'string', status: 'string' } },
  parties: { required: { name: 'string', kind: 'string', openingBalance: 'number' } },
  employees: { required: { name: 'string', role: 'string', payType: 'string', rate: 'number', active: 'boolean' } },
  attendance: { required: { date: 'date', marks: 'object' }, maps: ['marks'] },
  bills: {
    required: { billNo: 'string', date: 'date', customerId: 'string', total: 'number' },
    optional: { depthFt: 'number', drillingAmount: 'number', discount: 'number', slabs: 'array' },
    numberField: 'billNo',
  },
  fuel: { required: { date: 'date', vehicleId: 'string', source: 'string', litres: 'number', amount: 'number' } },
  accounts: { required: { name: 'string', kind: 'string', openingBalance: 'number' } },
  transactions: {
    required: { date: 'date', kind: 'string', amount: 'number', accountId: 'string', category: 'string' },
  },
  items: { required: { name: 'string', category: 'string', unit: 'string' } },
  warehouses: { required: { name: 'string' } },
  stockTxns: { required: { date: 'date', kind: 'string', itemId: 'string', warehouseId: 'string', qty: 'number' } },
  orders: {
    required: { orderNo: 'string', kind: 'string', date: 'date', partyId: 'string', lines: 'array', total: 'number' },
    numberField: 'orderNo',
  },
  jobs: {
    required: {
      jobNo: 'string',
      customerId: 'string',
      serviceType: 'string',
      stage: 'string',
      place: 'string',
      drilling: 'array',
      history: 'array',
    },
    optional: { scheduledDate: 'date', completedOn: 'date', estimate: 'number', lat: 'number', lng: 'number' },
    numberField: 'jobNo',
    lists: { history: 'at' },
  },
  quotations: { required: { ...taxDoc, quoteNo: 'string', status: 'string' }, numberField: 'quoteNo' },
  invoices: {
    required: { ...taxDoc, invoiceNo: 'string' },
    optional: { dueDate: 'date' },
    numberField: 'invoiceNo',
  },
  amcContracts: {
    required: {
      contractNo: 'string',
      customerId: 'string',
      startDate: 'date',
      endDate: 'date',
      frequency: 'string',
      amount: 'number',
      visits: 'array',
    },
    numberField: 'contractNo',
    lists: { visits: 'date' },
  },
  settings: {
    required: { company: 'object', stepRates: 'array', docCounters: 'object' },
    maps: ['company', 'docPrefixes', 'docCounters'],
  },
};

export const SETTINGS_ID = 'settings';

/** Settings that print on bills and invoices, or say where customers pay. Owner only. */
export const OWNER_SETTINGS: readonly string[] = ['company', 'docPrefixes', 'billPrefix', 'invoiceTerms'];

export type RecordData = Record<string, unknown>;

export const isObject = (v: unknown): v is RecordData => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 31 February is not. */
function isRealDay(v: string): boolean {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}

function matches(v: unknown, type: FieldType): boolean {
  switch (type) {
    case 'number':
      return typeof v === 'number' && Number.isFinite(v);
    case 'date':
      return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && isRealDay(v);
    case 'array':
      return Array.isArray(v);
    case 'object':
      return isObject(v);
    default:
      return typeof v === type;
  }
}

/** Why a record can't be stored, or '' when it is fine. */
export function problemWith(collection: string, data: RecordData): string {
  const spec = COLLECTIONS[collection]!;
  for (const [field, type] of Object.entries(spec.required)) {
    if (!matches(data[field], type)) return `${field} is missing or not valid`;
  }
  for (const [field, type] of Object.entries(spec.optional ?? {})) {
    if (data[field] != null && data[field] !== '' && !matches(data[field], type)) return `${field} is not valid`;
  }
  return '';
}

/**
 * Makes a record safe to store: number inputs sometimes hand over "450" as text, and
 * PostgreSQL refuses text with NUL characters or half an emoji, which would otherwise
 * stop that device from syncing at all.
 */
export function tidy(collection: string, data: RecordData): RecordData {
  const out = wellFormed(data) as RecordData;
  const spec = COLLECTIONS[collection]!;
  for (const [field, type] of Object.entries({ ...spec.required, ...spec.optional })) {
    const v = out[field];
    if (type === 'number' && typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) out[field] = Number(v);
  }
  return out;
}

function wellFormed(v: unknown): unknown {
  if (typeof v === 'string') return v.replaceAll('\0', '').toWellFormed();
  if (Array.isArray(v)) return v.map(wellFormed);
  if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [wellFormed(k), wellFormed(x)]));
  return v;
}
