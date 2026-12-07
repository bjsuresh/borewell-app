import { ChangeDetectionStrategy, Component, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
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
  IonTitle,
  IonToggle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { trashOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { Employee, EmployeeRole, PayType } from '../../core/models';
import { UiService } from '../../core/services/ui.service';
import { today } from '../../core/utils';
import { EMPLOYEE_ROLE, entries } from '../../shared/labels';

interface FormModel {
  name: string;
  phone: string;
  role: EmployeeRole;
  skills: string;
  vehicleId: string;
  payType: PayType;
  rate: number | null;
  joinDate: string;
  active: boolean;
}

@Component({
  selector: 'app-employee-form-page',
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
    IonToggle,
  ],
  template: `
    <ion-header class="bt-header">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/payroll" text="" />
        </ion-buttons>
        <ion-title>{{ editing() ? 'Edit ' + editing()!.name : 'Add staff' }}</ion-title>
        @if (editing()) {
          <ion-buttons slot="end">
            <ion-button color="danger" (click)="remove()" aria-label="Delete staff member">
              <ion-icon slot="icon-only" name="trash-outline" />
            </ion-button>
          </ion-buttons>
        }
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <form id="employee-form" class="page-wrap narrow" (ngSubmit)="save()" aria-label="Staff member">
        <fieldset class="panel">
          <legend class="legend">Person</legend>
          <div class="form-grid two">
            <ion-input
              name="name"
              label="Name"
              labelPlacement="stacked"
              fill="outline"
              autocomplete="name"
              [(ngModel)]="m.name"
              required
            />
            <ion-input
              name="phone"
              type="tel"
              inputmode="tel"
              label="Phone"
              labelPlacement="stacked"
              fill="outline"
              autocomplete="tel"
              [(ngModel)]="m.phone"
            />
            <ion-select
              name="role"
              label="Role"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [(ngModel)]="m.role"
            >
              @for (r of roles; track r[0]) {
                <ion-select-option [value]="r[0]">{{ r[1] }}</ion-select-option>
              }
            </ion-select>
            <ion-input
              name="skills"
              label="Skills (optional)"
              labelPlacement="stacked"
              fill="outline"
              helperText="Shown when assigning jobs, e.g. Pump installation, Electrician"
              [(ngModel)]="m.skills"
            />
            <ion-select
              name="vehicle"
              label="Works on"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [(ngModel)]="m.vehicleId"
            >
              <ion-select-option value="">Office / not fixed</ion-select-option>
              @for (v of vehicles(); track v.id) {
                <ion-select-option [value]="v.id">{{ v.name }} · {{ v.regNo }}</ion-select-option>
              }
            </ion-select>
            <ion-input
              name="join"
              type="date"
              label="Joined on"
              labelPlacement="stacked"
              fill="outline"
              [(ngModel)]="m.joinDate"
            />
            <ion-toggle
              name="active"
              [(ngModel)]="m.active"
              labelPlacement="start"
              justify="space-between"
              class="active-toggle"
              >Active (shows in attendance)</ion-toggle
            >
          </div>
        </fieldset>

        <fieldset class="panel section">
          <legend class="legend">Pay</legend>
          <span class="field-label" id="paytype-label">Paid</span>
          <ion-segment name="payType" [(ngModel)]="m.payType" aria-labelledby="paytype-label" class="pay-type">
            <ion-segment-button value="monthly">Monthly salary</ion-segment-button>
            <ion-segment-button value="daily">Daily wage</ion-segment-button>
          </ion-segment>
          <div class="form-grid two section">
            <ion-input
              name="rate"
              type="number"
              inputmode="decimal"
              min="0"
              [label]="m.payType === 'daily' ? 'Wage per day ₹' : 'Salary per month ₹'"
              labelPlacement="stacked"
              fill="outline"
              [helperText]="
                m.payType === 'daily'
                  ? 'Paid for each present day; half days count as ½.'
                  : 'Pro-rated by days present in the month.'
              "
              [(ngModel)]="m.rate"
              required
            />
          </div>
        </fieldset>
      </form>
    </ion-content>

    <ion-footer class="bt-footer">
      <div class="form-footer">
        <span class="total-label">{{
          editing() ? 'Changes apply to future salary sheets' : 'New staff appear in attendance at once'
        }}</span>
        <ion-button type="submit" form="employee-form" color="secondary" size="large">{{
          editing() ? 'Save changes' : 'Add staff'
        }}</ion-button>
      </div>
    </ion-footer>
  `,
  styles: `
    fieldset.panel {
      margin: 0;
      min-width: 0;
    }
    .legend {
      float: left;
      width: 100%;
      margin-bottom: 14px;
      padding: 0;
      font-size: 16px;
      font-weight: 700;
    }
    .legend + * {
      clear: both;
    }
    .field-label {
      display: block;
      font-size: 13px;
      font-weight: 600;
      color: var(--bt-text-2);
      margin-bottom: 8px;
    }
    .pay-type {
      max-width: 360px;
    }
    .active-toggle {
      align-self: center;
      font-size: 14px;
    }
  `,
})
export class EmployeeFormPage implements OnInit {
  readonly id = input<string>();

  private readonly db = inject(DbService);
  private readonly ui = inject(UiService);
  private readonly nav = inject(NavController);

  protected readonly roles = entries(EMPLOYEE_ROLE);
  protected readonly vehicles = this.db.vehicles.all;
  protected readonly editing = signal<Employee | undefined>(undefined);
  protected m!: FormModel;

  constructor() {
    addIcons({ trashOutline });
  }

  ngOnInit(): void {
    const e = this.db.employees.get(this.id());
    this.editing.set(e);
    this.m = e
      ? {
          name: e.name,
          phone: e.phone ?? '',
          role: e.role,
          skills: e.skills ?? '',
          vehicleId: e.vehicleId ?? '',
          payType: e.payType,
          rate: e.rate,
          joinDate: e.joinDate,
          active: e.active,
        }
      : {
          name: '',
          phone: '',
          role: 'helper',
          skills: '',
          vehicleId: '',
          payType: 'daily',
          rate: null,
          joinDate: today(),
          active: true,
        };
  }

  protected async save(): Promise<void> {
    const m = this.m;
    if (!m.name.trim()) return this.ui.toast('Enter a name', 'danger');
    const rate = Number(m.rate);
    if (!(rate > 0))
      return this.ui.toast(m.payType === 'daily' ? 'Enter the daily wage' : 'Enter the monthly salary', 'danger');

    const data = {
      name: m.name.trim(),
      phone: m.phone.trim() || undefined,
      role: m.role,
      skills: m.skills.trim() || undefined,
      vehicleId: m.vehicleId || undefined,
      payType: m.payType,
      rate,
      joinDate: m.joinDate || today(),
      active: m.active,
    };
    const existing = this.editing();
    if (existing) this.db.employees.update(existing.id, data);
    else this.db.employees.add(data);
    await this.ui.toast(existing ? `${data.name} updated` : `${data.name} added`);
    await this.nav.navigateBack(['/payroll'], { queryParams: { tab: 'staff' } });
  }

  protected async remove(): Promise<void> {
    const e = this.editing();
    if (!e) return;
    const hasPay = this.db.transactions.all().some((t) => t.employeeId === e.id);
    if (hasPay) {
      await this.ui.toast(`${e.name} has salary records. Switch “Active” off instead.`, 'danger');
      return;
    }
    const ok = await this.ui.confirm({
      header: `Delete ${e.name}?`,
      message: 'Their attendance marks stay in old days but they leave every list.',
      okText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    this.db.employees.remove(e.id);
    await this.ui.toast(`${e.name} deleted`, 'medium');
    await this.nav.navigateBack(['/payroll'], { queryParams: { tab: 'staff' } });
  }
}
