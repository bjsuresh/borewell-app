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
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { personAddOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { AmcContract, AmcFrequency, ID } from '../../core/models';
import { type AmcDraft, AmcService } from '../../core/services/amc.service';
import { UiService } from '../../core/services/ui.service';
import { addDays, addMonths, firstVisit, today } from '../../core/utils';
import { AMC_FREQUENCY, entries } from '../../shared/labels';
import { InrPipe } from '../../shared/pipes/inr.pipe';

const NEW_CUSTOMER = '__new__';

interface FormModel {
  customerId: ID;
  newCustomerName: string;
  newCustomerPhone: string;
  place: string;
  coverage: string;
  startDate: string;
  endDate: string;
  frequency: AmcFrequency;
  amount: number | null;
  nextVisit: string;
  notes: string;
}

@Component({
  selector: 'app-amc-form-page',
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
    IonTextarea,
    InrPipe,
  ],
  templateUrl: './amc-form.page.html',
  styles: `
    .new-customer {
      display: grid;
      grid-template-columns: auto 1fr 1fr;
      gap: 10px;
      align-items: center;
      padding: 12px;
      border-radius: 12px;
      background: var(--bt-tint-primary);
    }
    .new-customer > ion-icon {
      font-size: 22px;
      color: var(--ion-color-primary);
    }
    .length .chip-row {
      flex-wrap: wrap;
    }
    .summary {
      font-size: 14px;
    }
    @media (max-width: 639px) {
      .new-customer {
        grid-template-columns: 1fr;
      }
      .new-customer > ion-icon {
        display: none;
      }
    }
  `,
})
export class AmcFormPage implements OnInit {
  /** Route `:id/edit`. */
  readonly id = input<string>();
  /** Query `?customerId=` to start a contract for a customer. */
  readonly customerId = input<string>();

  private readonly db = inject(DbService);
  private readonly svc = inject(AmcService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly NEW_CUSTOMER = NEW_CUSTOMER;
  protected readonly frequencies = entries(AMC_FREQUENCY);
  protected readonly lengths = [6, 12, 24];
  protected readonly customers = computed(() =>
    this.db.parties
      .all()
      .filter((p) => p.kind === 'customer')
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  protected readonly editing = signal<AmcContract | undefined>(undefined);
  protected m!: FormModel;
  /** Once the owner types a next-visit date, stop recalculating it. */
  private nextTouched = false;

  constructor() {
    addIcons({ personAddOutline });
  }

  ngOnInit(): void {
    const c = this.db.amc.get(this.id());
    this.editing.set(c);
    if (c) {
      this.m = {
        customerId: c.customerId,
        newCustomerName: '',
        newCustomerPhone: '',
        place: c.place,
        coverage: c.coverage,
        startDate: c.startDate,
        endDate: c.endDate,
        frequency: c.frequency,
        amount: c.amount,
        nextVisit: c.nextVisit ?? '',
        notes: c.notes ?? '',
      };
      // Contracts with visits already logged keep their running schedule.
      this.nextTouched = c.visits.length > 0;
      return;
    }
    const start = today();
    const customer = this.db.parties.get(this.customerId());
    this.m = {
      customerId: customer?.id ?? '',
      newCustomerName: '',
      newCustomerPhone: '',
      place: customer?.place ?? '',
      coverage: '',
      startDate: start,
      endDate: addDays(addMonths(start, 12), -1),
      frequency: 'quarterly',
      amount: null,
      nextVisit: '',
      notes: '',
    };
    this.refreshNextVisit();
  }

  protected onCustomer(id: ID): void {
    this.m.customerId = id;
    const p = this.db.parties.get(id);
    if (p?.place && !this.m.place) this.m.place = p.place;
  }

  protected setLength(months: number): void {
    if (!this.m.startDate) return;
    this.m.endDate = addDays(addMonths(this.m.startDate, months), -1);
    this.refreshNextVisit();
  }

  protected lengthOn(months: number): boolean {
    return !!this.m.startDate && this.m.endDate === addDays(addMonths(this.m.startDate, months), -1);
  }

  protected onDates(): void {
    this.refreshNextVisit();
  }

  protected onNextVisit(value: string | null | undefined): void {
    this.m.nextVisit = value ?? '';
    this.nextTouched = true;
  }

  protected visitsInPeriod(): number {
    const m = this.m;
    if (!m.startDate || !m.endDate || m.endDate < m.startDate) return 0;
    const step = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 }[m.frequency];
    let n = 0;
    for (let d = addMonths(m.startDate, step); d <= m.endDate; d = addMonths(d, step)) n++;
    return n;
  }

  private refreshNextVisit(): void {
    if (this.nextTouched) return;
    const m = this.m;
    m.nextVisit = m.startDate && m.endDate ? (firstVisit(m.startDate, m.frequency, m.endDate) ?? '') : '';
  }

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
      m.customerId = customerId;
    }
    if (!customerId) return this.ui.toast('Choose a customer', 'danger');
    if (!m.coverage.trim()) return this.ui.toast('Say what the contract covers', 'danger');
    if (!m.startDate || !m.endDate) return this.ui.toast('Enter the start and end dates', 'danger');
    if (m.endDate <= m.startDate) return this.ui.toast('The end date must be after the start date', 'danger');
    const amount = Number(m.amount);
    if (m.amount === null || Number.isNaN(amount) || amount < 0)
      return this.ui.toast('Enter the contract amount', 'danger');
    if (m.nextVisit && (m.nextVisit < m.startDate || m.nextVisit > m.endDate)) {
      return this.ui.toast('The next visit must fall inside the contract period', 'danger');
    }

    const existing = this.editing();
    const draft: AmcDraft = {
      customerId,
      place: m.place.trim(),
      coverage: m.coverage.trim(),
      startDate: m.startDate,
      endDate: m.endDate,
      frequency: m.frequency,
      amount,
      nextVisit: m.nextVisit || undefined,
      renewedFromId: existing?.renewedFromId,
      notes: m.notes.trim() || undefined,
    };
    const saved = this.svc.save(draft, existing?.id);
    await this.ui.toast(existing ? `${saved.contractNo} updated` : `${saved.contractNo} created`);
    await this.router.navigate(['/amc', saved.id], { replaceUrl: true });
  }
}
