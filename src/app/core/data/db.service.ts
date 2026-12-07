import { inject, Injectable, signal } from '@angular/core';

import type {
  Account,
  AmcContract,
  AppSettings,
  AttendanceDay,
  Bill,
  DocKind,
  Employee,
  FuelEntry,
  ISODate,
  Invoice,
  Item,
  Job,
  Order,
  Party,
  Quotation,
  StockTxn,
  Transaction,
  Vehicle,
  Warehouse,
} from '../models';
import { fyShort, today } from '../utils';

import { Collection } from './collection';
import { buildSeed, defaultSettings, withDefaults } from './seed';
import { STORAGE_ADAPTER } from './storage.adapter';

const SETTINGS_KEY = 'settings';
const SCHEMA_KEY = 'schema';
/** 2: jobs, GST quotations and invoices, AMC contracts. */
const SCHEMA_VERSION = 2;

/**
 * The app's database: one collection per record type plus the settings document.
 * Feature services read and write through here; pages should go through those services.
 */
@Injectable({ providedIn: 'root' })
export class DbService {
  private readonly storage = inject(STORAGE_ADAPTER);

  readonly vehicles = new Collection<Vehicle>('vehicles', this.storage);
  readonly parties = new Collection<Party>('parties', this.storage);
  readonly employees = new Collection<Employee>('employees', this.storage);
  readonly attendance = new Collection<AttendanceDay>('attendance', this.storage);
  readonly bills = new Collection<Bill>('bills', this.storage);
  readonly fuel = new Collection<FuelEntry>('fuel', this.storage);
  readonly accounts = new Collection<Account>('accounts', this.storage);
  readonly transactions = new Collection<Transaction>('transactions', this.storage);
  readonly items = new Collection<Item>('items', this.storage);
  readonly warehouses = new Collection<Warehouse>('warehouses', this.storage);
  readonly stockTxns = new Collection<StockTxn>('stockTxns', this.storage);
  readonly orders = new Collection<Order>('orders', this.storage);
  readonly jobs = new Collection<Job>('jobs', this.storage);
  readonly quotations = new Collection<Quotation>('quotations', this.storage);
  readonly invoices = new Collection<Invoice>('invoices', this.storage);
  readonly amc = new Collection<AmcContract>('amcContracts', this.storage);

  private readonly settingsState = signal<AppSettings>(withDefaults(this.storage.read<AppSettings>(SETTINGS_KEY)));
  readonly settings = this.settingsState.asReadonly();

  private readonly collections = [
    this.vehicles,
    this.parties,
    this.employees,
    this.attendance,
    this.bills,
    this.fuel,
    this.accounts,
    this.transactions,
    this.items,
    this.warehouses,
    this.stockTxns,
    this.orders,
    this.jobs,
    this.quotations,
    this.invoices,
    this.amc,
  ] as const;

  constructor() {
    const schema = this.storage.read<number>(SCHEMA_KEY);
    if (schema == null) {
      this.loadDemoData();
    } else if (schema < SCHEMA_VERSION) {
      // New collections start empty; settings gain their new fields from the defaults.
      const s = this.settingsState();
      if (!s.incomeCategories.includes('Invoice receipt')) {
        this.settingsState.set({
          ...s,
          incomeCategories: [
            s.incomeCategories[0] ?? 'Bill receipt',
            'Invoice receipt',
            ...s.incomeCategories.slice(1),
          ],
        });
      }
      this.storage.write(SETTINGS_KEY, this.settingsState());
      this.storage.write(SCHEMA_KEY, SCHEMA_VERSION);
    }
  }

  saveSettings(patch: Partial<AppSettings>): void {
    const next = { ...this.settingsState(), ...patch };
    this.settingsState.set(next);
    this.storage.write(SETTINGS_KEY, next);
  }

  /** Allocates the next bill number, e.g. BT-0042. */
  nextBillNo(): string {
    const s = this.settingsState();
    this.saveSettings({ nextBillNo: s.nextBillNo + 1 });
    return `${s.billPrefix}-${String(s.nextBillNo).padStart(4, '0')}`;
  }

  nextOrderNo(kind: 'purchase' | 'sales'): string {
    const s = this.settingsState();
    this.saveSettings({ nextOrderNo: s.nextOrderNo + 1 });
    return `${kind === 'purchase' ? 'PO' : 'SO'}-${String(s.nextOrderNo).padStart(4, '0')}`;
  }

  /**
   * Allocates the next document number for the financial year of `date`,
   * e.g. INV/26-27/0007. Each kind restarts at 0001 every April.
   */
  nextDocNo(kind: DocKind, date: ISODate = today()): string {
    const s = this.settingsState();
    const fy = fyShort(date);
    const key = `${kind}:${fy}`;
    const n = (s.docCounters[key] ?? 0) + 1;
    this.saveSettings({ docCounters: { ...s.docCounters, [key]: n } });
    return `${s.docPrefixes[kind]}/${fy}/${String(n).padStart(4, '0')}`;
  }

  /** Everything, for backup. */
  exportAll(): Record<string, unknown> {
    const out: Record<string, unknown> = { [SCHEMA_KEY]: SCHEMA_VERSION, [SETTINGS_KEY]: this.settingsState() };
    for (const c of this.collections) out[c.key] = c.all();
    return out;
  }

  importAll(data: Record<string, unknown>): void {
    for (const c of this.collections) {
      const rows = data[c.key];
      (c as Collection<never>).replaceAll(Array.isArray(rows) ? (rows as never[]) : []);
    }
    this.settingsState.set(withDefaults(data[SETTINGS_KEY] as Partial<AppSettings> | undefined));
    this.storage.write(SETTINGS_KEY, this.settingsState());
    this.storage.write(SCHEMA_KEY, SCHEMA_VERSION);
  }

  loadDemoData(): void {
    this.importAll(buildSeed());
  }

  /** Wipes all records but keeps the company profile and rate tables. */
  clearAll(): void {
    const keep = this.settingsState();
    this.importAll({
      [SETTINGS_KEY]: {
        ...defaultSettings(),
        company: keep.company,
        stepRates: keep.stepRates,
        docPrefixes: keep.docPrefixes,
        defaultGstRate: keep.defaultGstRate,
        invoiceDueDays: keep.invoiceDueDays,
        invoiceTerms: keep.invoiceTerms,
      },
    });
    this.accounts.add({ name: 'Cash', kind: 'cash', openingBalance: 0 });
  }
}
