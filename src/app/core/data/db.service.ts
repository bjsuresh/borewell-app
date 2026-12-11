import { inject, Injectable, signal } from '@angular/core';

import type { Rows } from '../cloud/change-tracker';
import type { Rec } from '../cloud/changes';
import { WORKSPACE } from '../cloud/workspace';
import type {
  Account,
  AmcContract,
  AppSettings,
  AttendanceDay,
  BaseEntity,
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
  ThemePref,
  Transaction,
  Vehicle,
  Warehouse,
} from '../models';
import { fyShort, today } from '../utils';

import { Collection } from './collection';
import { buildSeed, defaultSettings, withDefaults } from './seed';
import { STORAGE_ADAPTER } from './storage.adapter';

/** Also the collection name and record id the server keeps the settings under. */
const SETTINGS_KEY = 'settings';
const THEME_KEY = 'theme';
const SCHEMA_KEY = 'schema';
type SavedSettings = AppSettings & { id?: string };
/** 2: jobs, GST quotations and invoices, AMC contracts. */
const SCHEMA_VERSION = 2;

/**
 * The app's database: one collection per record type plus the settings document.
 * Feature services read and write through here; pages should go through those services.
 */
@Injectable({ providedIn: 'root' })
export class DbService {
  private readonly storage = inject(STORAGE_ADAPTER);
  private readonly cloud = inject(WORKSPACE).kind === 'cloud';

  /** Set by the sync service: hears about every local write. */
  onChange?: (collection: string, before: readonly Rec[], after: readonly Rec[]) => void;

  readonly vehicles = this.collection<Vehicle>('vehicles');
  readonly parties = this.collection<Party>('parties');
  readonly employees = this.collection<Employee>('employees');
  readonly attendance = this.collection<AttendanceDay>('attendance');
  readonly bills = this.collection<Bill>('bills');
  readonly fuel = this.collection<FuelEntry>('fuel');
  readonly accounts = this.collection<Account>('accounts');
  readonly transactions = this.collection<Transaction>('transactions');
  readonly items = this.collection<Item>('items');
  readonly warehouses = this.collection<Warehouse>('warehouses');
  readonly stockTxns = this.collection<StockTxn>('stockTxns');
  readonly orders = this.collection<Order>('orders');
  readonly jobs = this.collection<Job>('jobs');
  readonly quotations = this.collection<Quotation>('quotations');
  readonly invoices = this.collection<Invoice>('invoices');
  readonly amc = this.collection<AmcContract>('amcContracts');

  /** As saved, without defaults filled in; null for a company that has none yet. */
  private savedSettings = this.storage.read<SavedSettings>(SETTINGS_KEY);
  private readonly settingsState = signal<AppSettings>(this.complete(this.savedSettings));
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
    // A company's records come from the server; there is nothing to prepare here.
    if (this.cloud) return;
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
    // Light or dark is a choice for each device, not for the whole company.
    if (this.cloud && patch.theme && Object.keys(patch).length === 1) {
      this.storage.write(THEME_KEY, patch.theme);
      this.settingsState.update((s) => ({ ...s, theme: patch.theme! }));
      return;
    }
    this.putSettings({ ...this.settingsState(), ...patch });
  }

  /** Allocates the next bill number, e.g. BT-0042. */
  nextBillNo(): string {
    const s = this.settingsState();
    const [n, text] = nextFree(
      s.nextBillNo,
      (i) => `${s.billPrefix}-${pad4(i)}`,
      this.bills.all().map((b) => b.billNo),
    );
    this.saveSettings({ nextBillNo: n + 1 });
    return text;
  }

  nextOrderNo(kind: 'purchase' | 'sales'): string {
    const s = this.settingsState();
    const [n, text] = nextFree(
      s.nextOrderNo,
      (i) => `${kind === 'purchase' ? 'PO' : 'SO'}-${pad4(i)}`,
      this.orders.all().map((o) => o.orderNo),
    );
    this.saveSettings({ nextOrderNo: n + 1 });
    return text;
  }

  /**
   * Allocates the next document number for the financial year of `date`,
   * e.g. INV/26-27/0007. Each kind restarts at 0001 every April.
   */
  nextDocNo(kind: DocKind, date: ISODate = today()): string {
    const s = this.settingsState();
    const fy = fyShort(date);
    const key = `${kind}:${fy}`;
    const used = {
      job: () => this.jobs.all().map((j) => j.jobNo),
      quote: () => this.quotations.all().map((q) => q.quoteNo),
      invoice: () => this.invoices.all().map((i) => i.invoiceNo),
      amc: () => this.amc.all().map((c) => c.contractNo),
    }[kind]();
    const [n, text] = nextFree((s.docCounters[key] ?? 0) + 1, (i) => `${s.docPrefixes[kind]}/${fy}/${pad4(i)}`, used);
    this.saveSettings({ docCounters: { ...s.docCounters, [key]: n } });
    return text;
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
      (c as unknown as Collection<never>).replaceAll(Array.isArray(rows) ? (rows as never[]) : []);
    }
    this.putSettings(withDefaults(data[SETTINGS_KEY] as Partial<AppSettings> | undefined));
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

  /* ---------- Working with a server ---------- */

  /** First sign-in of a new company: its own name on the paperwork, the usual rate tables, and a cash account. */
  startCompany(company: { name: string; owner: string; phone: string }): void {
    const d = defaultSettings();
    this.putSettings({
      ...d,
      company: { ...d.company, address: '', ...company },
      theme: this.settingsState().theme,
    });
    if (!this.accounts.all().length) this.accounts.add({ name: 'Cash', kind: 'cash', openingBalance: 0 });
  }

  get hasSettings(): boolean {
    return this.savedSettings !== null;
  }

  /** Names of everything the server keeps. */
  readonly collectionNames: readonly string[] = [...this.collections.map((c) => c.key), SETTINGS_KEY];

  /** A collection as the sync service needs it. The settings count as a collection with one record. */
  rowsOf(name: string): Rows | undefined {
    if (name !== SETTINGS_KEY) return this.collections.find((c) => c.key === name) as unknown as Rows | undefined;
    const row = () => (this.savedSettings ?? undefined) as Rec | undefined;
    return {
      get: row,
      all: () => [row()].filter((r) => r !== undefined),
      applyRemote: ([next]) => {
        this.savedSettings = (next as unknown as SavedSettings | undefined) ?? null;
        this.settingsState.set(this.complete(this.savedSettings));
        this.storage.write(SETTINGS_KEY, this.savedSettings);
      },
    };
  }

  /** Another tab of the app wrote this key. */
  reload(name: string): void {
    if (name === SETTINGS_KEY) {
      this.savedSettings = this.storage.read<SavedSettings>(SETTINGS_KEY);
      this.settingsState.set(this.complete(this.savedSettings));
    } else if (name === THEME_KEY) {
      this.settingsState.set(this.complete(this.savedSettings));
    } else this.collections.find((c) => c.key === name)?.reload();
  }

  private collection<T extends BaseEntity>(key: string): Collection<T> {
    return new Collection<T>(key, this.storage, (c, before, after) =>
      this.onChange?.(c, before as unknown as Rec[], after as unknown as Rec[]),
    );
  }

  /** Fills in what was never saved; on a server, with this device's own light or dark choice. */
  private complete(saved: SavedSettings | null): AppSettings {
    const s = withDefaults(saved);
    return this.cloud ? { ...s, theme: this.storage.read<ThemePref>(THEME_KEY) ?? 'system' } : s;
  }

  private putSettings(settings: AppSettings): void {
    const before = this.savedSettings;
    const next: SavedSettings = { ...settings, id: SETTINGS_KEY };
    this.savedSettings = next;
    this.settingsState.set(next);
    this.storage.write(SETTINGS_KEY, next);
    this.onChange?.(SETTINGS_KEY, before ? [before as unknown as Rec] : [], [next as unknown as Rec]);
  }
}

const pad4 = (n: number): string => String(n).padStart(4, '0');

/**
 * The first number from `from` on that no record has. Another phone, or a restored
 * backup, may already have used the one the counter points at.
 */
function nextFree(from: number, format: (n: number) => string, used: string[]): [number, string] {
  const taken = new Set(used);
  let n = from;
  while (taken.has(format(n))) n++;
  return [n, format(n)];
}
