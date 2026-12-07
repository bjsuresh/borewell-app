import { ChangeDetectionStrategy, Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, closeCircleOutline, personAddOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { Bill, BoreType, ChargeLine, ID, StepSlab, StockUse } from '../../core/models';
import { BillService, type BillDraft } from '../../core/services/bill.service';
import { boreDepth, boreYield, JobService } from '../../core/services/job.service';
import { UiService } from '../../core/services/ui.service';
import {
  type BillAmounts,
  computeBill,
  lineAmount,
  type StepBreakdown,
  stepRateBreakdown,
  today,
} from '../../core/utils';
import { BORE_TYPE, entries } from '../../shared/labels';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';

const NEW_CUSTOMER = '__new__';

interface FormModel {
  date: string;
  vehicleId: ID;
  customerId: ID;
  newCustomerName: string;
  newCustomerPhone: string;
  agentId: ID;
  billTo: 'customer' | 'agent';
  place: string;
  boreType: BoreType;
  diameter: number;
  depthFt: number | null;
  slabs: StepSlab[];
  casing: ChargeLine[];
  extras: ChargeLine[];
  agentFuelLitres: number | null;
  agentFuelRate: number | null;
  discount: number | null;
  agentCommission: number | null;
  waterYield: string;
  stockUsed: StockUse[];
  notes: string;
  /* new bills only */
  advance: number | null;
  advanceAccountId: ID;
}

@Component({
  selector: 'app-bill-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonFooter,
    IonButton,
    IonIcon,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonSegment,
    IonSegmentButton,
    IonTextarea,
    IonToggle,
    InrPipe,
    NumPipe,
  ],
  templateUrl: './bill-form.page.html',
  styleUrl: './bill-form.page.scss',
})
export class BillFormPage implements OnInit {
  /** Bound from the route `:id/edit`. */
  readonly id = input<string>();
  /** Query param: raise the point slip for this job (prefills customer, rig, depth, yield). */
  readonly jobId = input<string>();

  private readonly db = inject(DbService);
  private readonly bills = inject(BillService);
  private readonly jobs = inject(JobService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly NEW_CUSTOMER = NEW_CUSTOMER;
  protected readonly boreTypes = entries(BORE_TYPE);
  protected readonly diameters = [4.5, 6.5, 8, 10];
  protected readonly settings = this.db.settings;
  protected readonly rigs = computed(() => this.db.vehicles.all().filter((v) => v.kind === 'rig'));
  protected readonly customers = computed(() =>
    this.byName(this.db.parties.all().filter((p) => p.kind === 'customer')),
  );
  protected readonly agents = computed(() => this.byName(this.db.parties.all().filter((p) => p.kind === 'agent')));
  protected readonly accounts = this.db.accounts.all;
  protected readonly items = this.db.items.all;

  protected readonly editing = signal<Bill | undefined>(undefined);
  protected readonly editRates = signal(false);
  protected m!: FormModel;

  ngOnInit(): void {
    const existing = this.db.bills.get(this.id());
    this.editing.set(existing);
    const s = this.db.settings();
    this.m = existing
      ? {
          ...existing,
          newCustomerName: '',
          newCustomerPhone: '',
          agentId: existing.agentId ?? '',
          waterYield: existing.waterYield ?? '',
          notes: existing.notes ?? '',
          slabs: existing.slabs.map((x) => ({ ...x })),
          casing: existing.casing.map((x) => ({ ...x })),
          extras: existing.extras.map((x) => ({ ...x })),
          stockUsed: existing.stockUsed.map((x) => ({ ...x })),
          advance: null,
          advanceAccountId: '',
        }
      : {
          date: today(),
          vehicleId: this.rigs()[0]?.id ?? '',
          customerId: '',
          newCustomerName: '',
          newCustomerPhone: '',
          agentId: '',
          billTo: 'customer',
          place: '',
          boreType: 'new',
          diameter: 6.5,
          depthFt: null,
          slabs: s.stepRates.map((x) => ({ ...x })),
          casing: [],
          extras: [],
          agentFuelLitres: null,
          agentFuelRate: s.defaultDieselRate,
          discount: null,
          agentCommission: null,
          waterYield: '',
          stockUsed: [],
          notes: '',
          advance: null,
          advanceAccountId: this.db.accounts.all()[0]?.id ?? '',
        };
    if (!existing) this.prefillFromJob();
  }

  private prefillFromJob(): void {
    const job = this.db.jobs.get(this.jobId());
    if (!job) return;
    const depth = boreDepth(job);
    const gph = boreYield(job);
    this.m.customerId = job.customerId;
    this.m.place = job.place;
    if (job.vehicleId) this.m.vehicleId = job.vehicleId;
    if (job.serviceType === 'flushing') this.m.boreType = 'flushing';
    if (depth) this.m.depthFt = depth;
    if (gph) this.m.waterYield = `${gph} GPH`;
    this.m.notes = `Job ${job.jobNo}`;
  }

  constructor() {
    addIcons({ add, closeCircleOutline, personAddOutline });
  }

  /* ---------- live maths (re-evaluated as the user types) ---------- */

  protected get breakdown(): StepBreakdown {
    return stepRateBreakdown(this.m.depthFt ?? 0, this.m.slabs);
  }

  protected get amounts(): BillAmounts {
    return computeBill(this.draftNumbers());
  }

  protected readonly lineAmount = lineAmount;

  /* ---------- field reactions ---------- */

  protected onCustomer(id: ID): void {
    this.m.customerId = id;
    const p = this.db.parties.get(id);
    if (p?.place && !this.m.place) this.m.place = p.place;
  }

  protected onAgent(id: ID): void {
    this.m.agentId = id ?? '';
    this.m.billTo = id ? 'agent' : 'customer';
    if (!id) this.m.agentFuelLitres = null;
  }

  protected addCasing(preset?: ChargeLine): void {
    this.m.casing.push(preset ? { ...preset, qty: 0 } : { label: '', qty: 0, rate: 0 });
  }

  protected addExtra(label = ''): void {
    this.m.extras.push({ label, qty: 1, rate: 0 });
  }

  protected addSlab(): void {
    const last = this.m.slabs.at(-1);
    this.m.slabs.push(
      last ? { from: last.to, to: last.to + 100, rate: last.rate + 20 } : { from: 0, to: 300, rate: 90 },
    );
  }

  protected resetSlabs(): void {
    this.m.slabs = this.db.settings().stepRates.map((x) => ({ ...x }));
  }

  protected addStock(): void {
    this.m.stockUsed.push({ itemId: '', qty: 1 });
  }

  protected remove<T>(list: T[], i: number): void {
    list.splice(i, 1);
  }

  /* ---------- save ---------- */

  protected async save(): Promise<void> {
    const m = this.m;
    let customerId = m.customerId;

    if (customerId === NEW_CUSTOMER) {
      if (!m.newCustomerName.trim()) return this.ui.toast('Enter the new customer’s name', 'danger');
      customerId = this.db.parties.add({
        name: m.newCustomerName.trim(),
        phone: m.newCustomerPhone.trim(),
        kind: 'customer',
        place: m.place.trim(),
        openingBalance: 0,
      }).id;
    }
    if (!customerId) return this.ui.toast('Choose a customer', 'danger');
    if (!m.vehicleId) return this.ui.toast('Choose the rig that drilled this point', 'danger');
    if (!(m.depthFt && m.depthFt > 0)) return this.ui.toast('Enter the depth drilled in feet', 'danger');

    const draft: BillDraft = {
      date: m.date,
      vehicleId: m.vehicleId,
      customerId,
      agentId: m.agentId || undefined,
      billTo: m.agentId ? m.billTo : 'customer',
      place: m.place.trim(),
      boreType: m.boreType,
      diameter: Number(m.diameter),
      ...this.draftNumbers(),
      agentCommission: m.agentId && m.billTo === 'customer' ? Number(m.agentCommission) || 0 : 0,
      waterYield: m.waterYield.trim() || undefined,
      stockUsed: m.stockUsed
        .filter((s) => s.itemId && s.qty > 0)
        .map((s) => ({ itemId: s.itemId, qty: Number(s.qty) })),
      notes: m.notes.trim() || undefined,
    };

    const bill = this.bills.save(draft, this.editing()?.id);
    if (!this.editing() && this.db.jobs.get(this.jobId())) this.jobs.linkBill(this.jobId()!, bill.id);
    if (!this.editing() && m.advance && m.advance > 0 && m.advanceAccountId) {
      this.bills.receivePayment(bill, Number(m.advance), m.advanceAccountId, bill.date, 'Advance');
    }
    await this.ui.toast(this.editing() ? `${bill.billNo} updated` : `${bill.billNo} saved`);
    await this.router.navigate(['/bills', bill.id], { replaceUrl: true });
  }

  private draftNumbers() {
    const m = this.m;
    const clean = (lines: ChargeLine[]) =>
      lines
        .filter((l) => l.label.trim() || l.qty * l.rate)
        .map((l) => ({ label: l.label.trim(), qty: Number(l.qty) || 0, rate: Number(l.rate) || 0 }));
    return {
      depthFt: Number(m.depthFt) || 0,
      slabs: m.slabs.map((s) => ({ from: Number(s.from), to: Number(s.to), rate: Number(s.rate) })),
      casing: clean(m.casing),
      extras: clean(m.extras),
      agentFuelLitres: m.agentId ? Number(m.agentFuelLitres) || 0 : 0,
      agentFuelRate: Number(m.agentFuelRate) || 0,
      discount: Number(m.discount) || 0,
    };
  }

  private byName<T extends { name: string }>(rows: T[]): T[] {
    return [...rows].sort((a, b) => a.name.localeCompare(b.name));
  }
}
