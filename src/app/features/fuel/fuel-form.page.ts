import { ChangeDetectionStrategy, Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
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
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationCircleOutline, receiptOutline, trashOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { FuelEntry, FuelSource, ID } from '../../core/models';
import { FuelService } from '../../core/services/fuel.service';
import { UiService } from '../../core/services/ui.service';
import { round2, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { InrPipe } from '../../shared/pipes/inr.pipe';

/** Sentinel for "bought on credit" in the Paid-from select. */
const ON_CREDIT = '';

interface FormModel {
  date: string;
  vehicleId: ID;
  source: FuelSource;
  vendorId: ID;
  paidFromAccountId: ID;
  agentId: ID;
  litres: number | null;
  rate: number | null;
  meter: number | null;
  notes: string;
}

@Component({
  selector: 'app-fuel-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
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
    EmptyStateComponent,
    InrPipe,
  ],
  templateUrl: './fuel-form.page.html',
  styles: `
    .bill-note {
      display: flex;
      gap: 12px;
      align-items: flex-start;
    }
    .bill-note ion-icon {
      font-size: 24px;
      color: var(--ion-color-primary);
      flex: none;
    }
    .bill-note p {
      margin: 0 0 12px;
      color: var(--bt-text-2);
    }
    .source {
      max-width: 320px;
    }
    .field-label {
      display: block;
      font-size: 13px;
      font-weight: 600;
      color: var(--bt-text-2);
      margin-bottom: 8px;
    }
  `,
})
export class FuelFormPage implements OnInit {
  readonly id = input<string>();
  /** Optional prefill from `/fuel/new?vehicleId=…`. */
  readonly vehicleId = input<string>();

  private readonly db = inject(DbService);
  private readonly fuel = inject(FuelService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly ON_CREDIT = ON_CREDIT;
  protected readonly vehicles = this.db.vehicles.all;
  protected readonly accounts = this.db.accounts.all;
  protected readonly vendors = computed(() => this.db.parties.all().filter((p) => p.kind === 'vendor'));
  protected readonly agents = computed(() => this.db.parties.all().filter((p) => p.kind === 'agent'));

  protected readonly editing = signal<FuelEntry | undefined>(undefined);
  protected readonly notFound = signal(false);
  protected m!: FormModel;

  constructor() {
    addIcons({ trashOutline, informationCircleOutline, receiptOutline });
  }

  ngOnInit(): void {
    const id = this.id();
    const existing = this.db.fuel.get(id);
    this.editing.set(existing);
    this.notFound.set(!!id && !existing);

    const vendors = this.vendors();
    this.m = existing
      ? {
          date: existing.date,
          vehicleId: existing.vehicleId,
          source: existing.source,
          vendorId: existing.vendorId ?? '',
          paidFromAccountId: existing.paidFromAccountId ?? ON_CREDIT,
          agentId: existing.agentId ?? '',
          litres: existing.litres,
          rate: existing.rate,
          meter: existing.meter ?? null,
          notes: existing.notes ?? '',
        }
      : {
          date: today(),
          vehicleId:
            this.vehicleId() ??
            this.db.vehicles.all().find((v) => v.kind === 'rig')?.id ??
            this.db.vehicles.all()[0]?.id ??
            '',
          source: 'company',
          vendorId: vendors[0]?.id ?? '',
          paidFromAccountId: this.db.accounts.all()[0]?.id ?? ON_CREDIT,
          agentId: '',
          litres: null,
          rate: this.db.settings().defaultDieselRate,
          meter: null,
          notes: '',
        };
  }

  protected get amount(): number {
    return round2((Number(this.m.litres) || 0) * (Number(this.m.rate) || 0));
  }

  protected async save(): Promise<void> {
    const m = this.m;
    const litres = Number(m.litres);
    const rate = Number(m.rate);
    if (!m.vehicleId) return this.ui.toast('Choose the vehicle', 'danger');
    if (!(litres > 0)) return this.ui.toast('Enter the litres filled', 'danger');
    if (!(rate > 0)) return this.ui.toast('Enter the rate per litre', 'danger');
    if (m.source === 'agent' && !m.agentId) return this.ui.toast('Choose the agent who supplied the diesel', 'danger');

    const company = m.source === 'company';
    this.fuel.save(
      {
        date: m.date,
        vehicleId: m.vehicleId,
        source: m.source,
        litres,
        rate,
        amount: this.amount,
        vendorId: company ? m.vendorId || undefined : undefined,
        paidFromAccountId: company ? m.paidFromAccountId || undefined : undefined,
        agentId: company ? undefined : m.agentId,
        meter: m.meter != null && String(m.meter) !== '' ? Number(m.meter) : undefined,
        notes: m.notes.trim() || undefined,
      },
      this.editing()?.id,
    );
    await this.ui.toast(this.editing() ? 'Diesel entry updated' : 'Diesel entry saved');
    await this.router.navigateByUrl('/fuel', { replaceUrl: true });
  }

  protected async remove(): Promise<void> {
    const f = this.editing();
    if (!f) return;
    const ok = await this.ui.confirm({
      header: 'Delete this diesel entry?',
      message: f.paidFromAccountId ? 'The matching Diesel expense in the cash book is removed too.' : undefined,
      okText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    this.fuel.remove(f.id);
    await this.ui.toast('Diesel entry deleted', 'medium');
    await this.router.navigateByUrl('/fuel', { replaceUrl: true });
  }

  protected billNo(f: FuelEntry): string {
    return this.db.bills.get(f.billId)?.billNo ?? 'its bill';
  }
}
