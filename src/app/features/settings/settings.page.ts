import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonLabel,
  IonMenuButton,
  IonNote,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  closeCircleOutline,
  close,
  cloudDownloadOutline,
  cloudUploadOutline,
  flaskOutline,
  logOutOutline,
  phonePortraitOutline,
  trashOutline,
  walletOutline,
} from 'ionicons/icons';

import { environment } from '../../../environments/environment';
import { ApiService } from '../../core/cloud/api.service';
import { SyncService } from '../../core/cloud/sync.service';
import { readVersion1Data } from '../../core/cloud/workspace';
import { DbService } from '../../core/data/db.service';
import type { AppSettings, ChargeLine, CompanyProfile, DocKind, StepSlab, ThemePref } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { UiService } from '../../core/services/ui.service';
import { fyShort, stepRateBreakdown, today } from '../../core/utils';
import { signOut } from '../../layout/sign-out';
import { GST_RATES, ROLE } from '../../shared/labels';
import { InrPipe } from '../../shared/pipes/inr.pipe';
import { ago } from '../jobs/jobs.ui';

interface Billing {
  billPrefix: string;
  nextBillNo: number | null;
  defaultDieselRate: number | null;
}

interface GstForm {
  docPrefixes: Record<DocKind, string>;
  defaultGstRate: number;
  invoiceDueDays: number | null;
  invoiceTerms: string;
}

interface SlabRow {
  from: number | null;
  to: number | null;
  rate: number | null;
}

@Component({
  selector: 'app-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    IonInput,
    IonTextarea,
    IonSelect,
    IonSelectOption,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonNote,
    InrPipe,
  ],
  templateUrl: './settings.page.html',
  styleUrl: './settings.page.scss',
})
export class SettingsPage {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly themeSvc = inject(ThemeService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);
  private readonly api = inject(ApiService);
  protected readonly sync = inject(SyncService);

  protected readonly isCloud = this.auth.isCloud;
  protected readonly isDemo = this.auth.isDemo;
  protected readonly isOwner = this.auth.isOwner;
  protected readonly isOffice = this.auth.isOffice;
  protected readonly roleLabel = computed(() => ROLE[this.auth.role()]);
  protected readonly ago = ago;

  protected readonly appName = environment.appName;
  protected readonly tagline = environment.tagline;
  protected readonly version = environment.version;
  protected readonly theme = computed(() => this.db.settings().theme);
  protected readonly user = this.auth.user;

  protected readonly sections = computed(() => {
    const owner = this.isOwner();
    const office = this.isOffice();
    return [
      { id: 'set-company', label: 'Company', show: owner },
      { id: 'set-gst', label: 'GST & invoices', show: owner },
      { id: 'set-billing', label: 'Billing', show: office },
      { id: 'set-rates', label: 'Step rates', show: office },
      { id: 'set-presets', label: 'Presets', show: office },
      { id: 'set-categories', label: 'Categories', show: office },
      { id: 'set-look', label: 'Appearance', show: true },
      { id: 'set-security', label: 'Security', show: !this.isDemo },
      { id: 'set-staff', label: 'Staff sign-ins', show: this.isCloud && owner },
      { id: 'set-sync', label: 'Sync', show: this.isCloud },
      { id: 'set-data', label: 'Backup & data', show: office },
    ].filter((s) => s.show);
  });

  /* Local editable copies; each section saves its own slice of settings. */
  protected company!: CompanyProfile;
  protected billing!: Billing;
  protected gst!: GstForm;
  protected readonly docKinds: { key: DocKind; label: string }[] = [
    { key: 'job', label: 'Job' },
    { key: 'quote', label: 'Quotation' },
    { key: 'invoice', label: 'Invoice' },
    { key: 'amc', label: 'AMC contract' },
  ];
  protected slabs!: SlabRow[];
  protected casing!: ChargeLine[];
  protected extras!: string[];
  protected income!: string[];
  protected expense!: string[];
  protected newExtra = '';
  protected newIncome = '';
  protected newExpense = '';
  protected previewDepth: number | null = 500;
  protected pin = { current: '', next: '', confirm: '' };
  protected password = { current: '', next: '', confirm: '' };
  protected readonly busy = signal(false);
  /** Records left on this device by version 1, offered to the owner of a company on the server. */
  private readonly version1 = this.isCloud ? readVersion1Data() : null;
  protected readonly version1Bills = this.version1 ? (this.version1['bills'] as unknown[]).length : null;
  protected readonly slabError = signal('');

  constructor() {
    addIcons({
      add,
      close,
      closeCircleOutline,
      cloudDownloadOutline,
      cloudUploadOutline,
      flaskOutline,
      logOutOutline,
      phonePortraitOutline,
      trashOutline,
      walletOutline,
    });
    this.load();
  }

  /** (Re)read every section from saved settings, e.g. after a restore. */
  private load(): void {
    const s = this.db.settings();
    this.company = { ...s.company };
    this.billing = { billPrefix: s.billPrefix, nextBillNo: s.nextBillNo, defaultDieselRate: s.defaultDieselRate };
    this.gst = {
      docPrefixes: { ...s.docPrefixes },
      defaultGstRate: s.defaultGstRate,
      invoiceDueDays: s.invoiceDueDays,
      invoiceTerms: s.invoiceTerms,
    };
    this.slabs = s.stepRates.map((x) => ({ ...x }));
    this.casing = s.casingPresets.map((x) => ({ ...x }));
    this.extras = [...s.extraPresets];
    this.income = [...s.incomeCategories];
    this.expense = [...s.expenseCategories];
    this.slabError.set('');
  }

  protected jump(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- Company & billing ---------- */

  protected async saveCompany(): Promise<void> {
    if (!this.company.name.trim()) return this.ui.toast('Enter the business name', 'danger');
    const trimmed = Object.fromEntries(
      Object.entries(this.company).map(([k, v]) => [k, String(v ?? '').trim()]),
    ) as unknown as CompanyProfile;
    this.db.saveSettings({ company: trimmed });
    await this.ui.toast('Company details saved');
  }

  protected async saveBilling(): Promise<void> {
    const prefix = this.billing.billPrefix.trim().toUpperCase();
    const next = Math.floor(Number(this.billing.nextBillNo));
    const rate = Number(this.billing.defaultDieselRate);
    if (!/^[A-Z0-9-]{1,8}$/.test(prefix)) return this.ui.toast('Prefix: up to 8 letters or digits', 'danger');
    if (!(next >= 1)) return this.ui.toast('Next bill number must be 1 or more', 'danger');
    if (!(rate > 0)) return this.ui.toast('Enter the diesel rate per litre', 'danger');
    const clash = this.db.bills.all().some((b) => b.billNo === `${prefix}-${String(next).padStart(4, '0')}`);
    if (clash)
      return this.ui.toast(
        `${prefix}-${String(next).padStart(4, '0')} is already used. Pick a higher number.`,
        'danger',
      );
    this.db.saveSettings({ billPrefix: prefix, nextBillNo: next, defaultDieselRate: rate });
    this.billing.billPrefix = prefix;
    await this.ui.toast('Billing settings saved');
  }

  protected get nextBillPreview(): string {
    const n = Math.max(1, Math.floor(Number(this.billing.nextBillNo) || 1));
    return `${(this.billing.billPrefix || 'BT').trim().toUpperCase()}-${String(n).padStart(4, '0')}`;
  }

  /* ---------- GST & invoices ---------- */

  protected get gstRates(): number[] {
    return GST_RATES.includes(this.gst.defaultGstRate)
      ? GST_RATES
      : [...GST_RATES, this.gst.defaultGstRate].sort((a, b) => a - b);
  }

  /** e.g. INV/26-27/0008 — the number the next invoice will get. */
  protected nextDocPreview(kind: DocKind): string {
    const fy = fyShort(today());
    const n = (this.db.settings().docCounters[`${kind}:${fy}`] ?? 0) + 1;
    const prefix = (this.gst.docPrefixes[kind] || '?').trim().toUpperCase();
    return `${prefix}/${fy}/${String(n).padStart(4, '0')}`;
  }

  protected async saveGst(): Promise<void> {
    const c = this.company;
    const upi = (c.upiId ?? '').trim();
    const ifsc = (c.ifsc ?? '').trim().toUpperCase();
    const gstin = (c.gstin ?? '').trim().toUpperCase();
    if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) return this.ui.toast('GSTIN has 15 letters and digits', 'danger');
    if (upi && !/^[\w.-]{2,256}@[a-zA-Z][\w.-]{1,63}$/.test(upi))
      return this.ui.toast('UPI ID looks like name@bank (e.g. sriborewells@okaxis)', 'danger');
    if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))
      return this.ui.toast('IFSC is 11 characters, e.g. SBIN0001234', 'danger');

    const prefixes = {} as Record<DocKind, string>;
    for (const k of this.docKinds) {
      const p = (this.gst.docPrefixes[k.key] ?? '').trim().toUpperCase();
      if (!/^[A-Z0-9-]{1,6}$/.test(p)) return this.ui.toast(`${k.label} prefix: 1–6 letters or digits`, 'danger');
      prefixes[k.key] = p;
    }
    if (new Set(Object.values(prefixes)).size < this.docKinds.length)
      return this.ui.toast('Give each document type its own prefix', 'danger');
    const due = Math.floor(Number(this.gst.invoiceDueDays));
    if (!(due >= 0 && due <= 365)) return this.ui.toast('Due days: 0 to 365', 'danger');

    this.company = {
      ...c,
      gstin,
      upiId: upi,
      ifsc,
      state: (c.state ?? '').trim(),
      bankName: (c.bankName ?? '').trim(),
      bankAccount: (c.bankAccount ?? '').trim(),
    };
    const patch: Partial<AppSettings> = {
      company: this.company,
      docPrefixes: prefixes,
      defaultGstRate: Number(this.gst.defaultGstRate) || 0,
      invoiceDueDays: due,
      invoiceTerms: this.gst.invoiceTerms.trim(),
    };
    this.db.saveSettings(patch);
    this.gst.docPrefixes = { ...prefixes };
    await this.ui.toast('GST & invoice settings saved');
  }

  /* ---------- Step rates ---------- */

  protected addSlab(): void {
    const last = this.slabs.at(-1);
    const to = Number(last?.to) || 0;
    this.slabs.push(
      last ? { from: to, to: to + 100, rate: (Number(last.rate) || 0) + 20 } : { from: 0, to: 300, rate: 90 },
    );
    this.slabError.set('');
  }

  protected removeSlab(i: number): void {
    this.slabs.splice(i, 1);
    this.slabError.set('');
  }

  private numericSlabs(): StepSlab[] {
    return this.slabs.map((s) => ({ from: Number(s.from), to: Number(s.to), rate: Number(s.rate) }));
  }

  /** Slabs must start at 0 and run in order, each beginning where the last ended. */
  private validateSlabs(slabs: StepSlab[]): string {
    if (!slabs.length) return 'Add at least one slab.';
    for (let i = 0; i < slabs.length; i++) {
      const s = slabs[i];
      const n = i + 1;
      if (
        ![s.from, s.to, s.rate].every(Number.isFinite) ||
        this.slabs[i].from === null ||
        this.slabs[i].to === null ||
        this.slabs[i].rate === null
      ) {
        return `Slab ${n}: fill in from, to and rate.`;
      }
      if (s.from < 0 || s.rate < 0) return `Slab ${n}: values can’t be negative.`;
      if (s.to <= s.from) return `Slab ${n}: “to” (${s.to} ft) must be more than “from” (${s.from} ft).`;
      if (i === 0 && s.from !== 0) return 'The first slab must start at 0 ft.';
      if (i > 0) {
        const prev = slabs[i - 1];
        if (s.from < prev.to)
          return `Slab ${n} overlaps slab ${i}: it starts at ${s.from} ft but slab ${i} runs to ${prev.to} ft.`;
        if (s.from > prev.to) return `Gap between slab ${i} and ${n}: feet ${prev.to}–${s.from} would not be charged.`;
      }
    }
    return '';
  }

  protected get ratePreview(): number {
    const slabs = this.numericSlabs();
    return this.validateSlabs(slabs) ? 0 : stepRateBreakdown(Number(this.previewDepth) || 0, slabs).total;
  }

  protected async saveSlabs(): Promise<void> {
    const slabs = this.numericSlabs();
    const err = this.validateSlabs(slabs);
    this.slabError.set(err);
    if (err) return;
    this.db.saveSettings({ stepRates: slabs });
    await this.ui.toast('Step rates saved. New bills use them; old bills keep theirs.');
  }

  protected resetSlabsFromSaved(): void {
    this.slabs = this.db.settings().stepRates.map((x) => ({ ...x }));
    this.slabError.set('');
  }

  /* ---------- Presets ---------- */

  protected addCasing(): void {
    this.casing.push({ label: '', qty: 0, rate: 0 });
  }

  protected addExtra(): void {
    const v = this.newExtra.trim();
    if (v && !this.extras.some((x) => x.toLowerCase() === v.toLowerCase())) this.extras.push(v);
    this.newExtra = '';
  }

  protected async savePresets(): Promise<void> {
    const casing = this.casing
      .map((c) => ({ label: c.label.trim(), qty: 0, rate: Number(c.rate) || 0 }))
      .filter((c) => c.label);
    if (casing.some((c) => c.rate < 0)) return this.ui.toast('Casing rates can’t be negative', 'danger');
    this.db.saveSettings({ casingPresets: casing, extraPresets: [...this.extras] });
    this.casing = casing.map((c) => ({ ...c }));
    await this.ui.toast('Bill presets saved');
  }

  /* ---------- Categories ---------- */

  protected addCategory(kind: 'income' | 'expense'): void {
    const list = kind === 'income' ? this.income : this.expense;
    const v = (kind === 'income' ? this.newIncome : this.newExpense).trim();
    if (v && !list.some((x) => x.toLowerCase() === v.toLowerCase())) list.push(v);
    if (kind === 'income') this.newIncome = '';
    else this.newExpense = '';
  }

  protected removeFrom<T>(list: T[], i: number): void {
    list.splice(i, 1);
  }

  protected async saveCategories(): Promise<void> {
    if (!this.income.length || !this.expense.length)
      return this.ui.toast('Keep at least one income and one expense category', 'danger');
    this.db.saveSettings({ incomeCategories: [...this.income], expenseCategories: [...this.expense] });
    await this.ui.toast('Categories saved');
  }

  /* ---------- Appearance & security ---------- */

  protected setTheme(value: unknown): void {
    if (value === 'system' || value === 'light' || value === 'dark') this.themeSvc.set(value as ThemePref);
  }

  protected async changePin(): Promise<void> {
    const { current, next, confirm } = this.pin;
    if (!/^\d{4}$/.test(next)) return this.ui.toast('The new PIN must be exactly 4 digits', 'danger');
    if (next !== confirm) return this.ui.toast('The two new PINs don’t match', 'danger');
    if (!this.auth.changePin(current, next)) return this.ui.toast('The current PIN is not right', 'danger');
    this.pin = { current: '', next: '', confirm: '' };
    await this.ui.toast('PIN changed');
  }

  protected signOut(): Promise<void> {
    return signOut(this.auth, this.sync, this.ui, this.router);
  }

  protected async changePassword(): Promise<void> {
    const { current, next, confirm } = this.password;
    if (!current) return this.ui.toast('Enter your current password', 'danger');
    if (next !== confirm) return this.ui.toast('The two new passwords don’t match', 'danger');
    this.busy.set(true);
    try {
      await this.api.changePassword(current, next);
      this.password = { current: '', next: '', confirm: '' };
      await this.ui.toast('Password changed. Your other devices are signed out.');
    } catch (err) {
      await this.ui.toast((err as Error).message, 'danger', 4000);
    } finally {
      this.busy.set(false);
    }
  }

  protected async newRecoveryCode(): Promise<void> {
    const password = await this.ui.askPassword({
      header: 'New recovery code',
      message: 'The old code stops working. Enter your password to go on.',
      okText: 'Make a new code',
    });
    if (!password) return;
    try {
      const code = await this.api.newRecoveryCode(password);
      await this.ui.notice({
        header: code,
        message:
          'Write this down and keep it somewhere safe. It is shown once, and is the only way back in if you forget your password.',
        okText: 'I have saved it',
      });
    } catch (err) {
      await this.ui.toast((err as Error).message, 'danger', 4000);
    }
  }

  protected syncNow(): void {
    this.sync
      .now()
      .then(() => this.ui.toast('Up to date'))
      .catch((err: Error) => this.ui.toast(err.message, 'danger', 4000));
  }

  /* ---------- Backup & data ---------- */

  protected async exportBackup(): Promise<void> {
    const json = JSON.stringify(this.db.exportAll(), null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `boretrack-backup-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    await this.ui.toast('Backup downloaded');
  }

  protected async importBackup(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      return this.ui.toast('That file is not valid JSON', 'danger');
    }
    const rec = data as Record<string, unknown> | null;
    if (!rec || typeof rec !== 'object' || !Array.isArray(rec['bills']) || typeof rec['settings'] !== 'object') {
      return this.ui.toast('That file is not a BoreTrack backup', 'danger');
    }
    const ok = await this.ui.confirm({
      header: 'Restore this backup?',
      message: `${
        this.isCloud ? 'All records of the company, on every device,' : 'Everything on this device'
      } will be replaced with “${file.name}” (${(rec['bills'] as unknown[]).length} bills). Download a backup first if you may need today’s data.`,
      okText: 'Restore',
      destructive: true,
    });
    if (!ok) return;
    this.db.importAll(rec);
    this.load();
    await this.ui.toast('Backup restored');
  }

  protected async importVersion1(): Promise<void> {
    if (!this.version1) return;
    const ok = await this.ui.confirm({
      header: 'Bring in version 1 data?',
      message: `The company’s records on the server are replaced with what this device kept before the update (${this.version1Bills} bills). If version 1 only held sample data, don’t do this.`,
      okText: 'Bring it in',
      destructive: true,
    });
    if (!ok) return;
    this.db.importAll(this.version1);
    this.load();
    await this.ui.toast('Version 1 data added. It is now going up to the server.', 'success', 4000);
  }

  protected async loadDemo(): Promise<void> {
    const ok = await this.ui.confirm({
      header: 'Load demo data?',
      message:
        'All current records are replaced with a sample two-rig business. Download a backup first if you need your data.',
      okText: 'Load demo',
      destructive: true,
    });
    if (!ok) return;
    this.db.loadDemoData();
    this.load();
    await this.ui.toast('Demo data loaded');
  }

  protected async eraseAll(): Promise<void> {
    const ok = await this.ui.confirm({
      header: 'Erase all data?',
      message: `Every job, bill, invoice, payment, diesel entry, stock record, order and staff record ${
        this.isCloud ? 'of the company, on every device,' : 'on this device'
      } is deleted. Company details and step rates are kept. This cannot be undone.`,
      okText: 'Erase everything',
      destructive: true,
    });
    if (!ok) return;
    this.db.clearAll();
    this.load();
    await this.ui.toast('All data erased', 'medium');
  }
}
