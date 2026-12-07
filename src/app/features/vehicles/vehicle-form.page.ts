import { ChangeDetectionStrategy, Component, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';

import { DbService } from '../../core/data/db.service';
import type { Vehicle, VehicleKind, VehicleStatus } from '../../core/models';
import { UiService } from '../../core/services/ui.service';
import { entries, VEHICLE_KIND, VEHICLE_STATUS } from '../../shared/labels';

interface FormModel {
  name: string;
  regNo: string;
  kind: VehicleKind;
  make: string;
  status: VehicleStatus;
  notes: string;
  /** New rigs only: create a store for the stock carried on the rig. */
  createStore: boolean;
}

@Component({
  selector: 'app-vehicle-form-page',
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
    IonInput,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonToggle,
  ],
  templateUrl: './vehicle-form.page.html',
  styles: `
    fieldset.panel {
      margin: 0;
      min-width: 0;
    }
    .panel-legend {
      float: left;
      width: 100%;
      margin-bottom: 14px;
      padding: 0;
      font-size: 16px;
      font-weight: 700;
    }
    .panel-legend + * {
      clear: both;
    }
    .store-toggle {
      margin-top: 4px;
      font-size: 14px;
      color: var(--bt-text-2);
    }
    .hint {
      margin: 14px 0 0;
    }
  `,
})
export class VehicleFormPage implements OnInit {
  /** Bound from the route `:id/edit`. */
  readonly id = input<string>();

  private readonly db = inject(DbService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly kinds = entries(VEHICLE_KIND);
  protected readonly statuses = entries(VEHICLE_STATUS);
  protected readonly editing = signal<Vehicle | undefined>(undefined);
  protected m!: FormModel;

  ngOnInit(): void {
    const v = this.db.vehicles.get(this.id());
    this.editing.set(v);
    this.m = v
      ? {
          name: v.name,
          regNo: v.regNo,
          kind: v.kind,
          make: v.make ?? '',
          status: v.status,
          notes: v.notes ?? '',
          createStore: false,
        }
      : { name: '', regNo: '', kind: 'rig', make: '', status: 'active', notes: '', createStore: true };
  }

  protected async save(): Promise<void> {
    const m = this.m;
    const name = m.name.trim();
    const regNo = m.regNo.trim().toUpperCase();
    if (!name) return this.ui.toast('Give the vehicle a name, e.g. Rig 3', 'danger');
    if (!regNo) return this.ui.toast('Enter the registration number', 'danger');

    const clash = this.db.vehicles
      .all()
      .find((v) => v.regNo.replace(/\s/g, '') === regNo.replace(/\s/g, '') && v.id !== this.editing()?.id);
    if (clash) return this.ui.toast(`${clash.name} already has ${clash.regNo}`, 'danger');

    const data = {
      name,
      regNo,
      kind: m.kind,
      make: m.make.trim() || undefined,
      status: m.status,
      notes: m.notes.trim() || undefined,
    };
    const existing = this.editing();
    const vehicle = existing ? this.db.vehicles.update(existing.id, data) : this.db.vehicles.add(data);

    if (!existing && m.kind === 'rig' && m.createStore) {
      this.db.warehouses.add({ name: `On ${name}`, vehicleId: vehicle.id });
    }

    await this.ui.toast(existing ? `${name} updated` : `${name} added`);
    await this.router.navigate(['/vehicles', vehicle.id], { replaceUrl: true });
  }
}
