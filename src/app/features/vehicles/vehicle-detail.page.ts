import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  createOutline,
  peopleOutline,
  receiptOutline,
  removeCircleOutline,
  trashOutline,
  trendingUpOutline,
  waterOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { DateRange } from '../../core/models';
import { ReportService } from '../../core/services/report.service';
import { UiService } from '../../core/services/ui.service';
import { inRange, monthRange } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PeriodFilterComponent } from '../../shared/components/period-filter.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { BORE_TYPE, EMPLOYEE_ROLE, VEHICLE_KIND, VEHICLE_STATUS } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

@Component({
  selector: 'app-vehicle-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    PeriodFilterComponent,
    StatCardComponent,
    EmptyStateComponent,
    InrPipe,
    NumPipe,
    LookupPipe,
    DayPipe,
  ],
  templateUrl: './vehicle-detail.page.html',
  styleUrl: './vehicle-detail.page.scss',
})
export class VehicleDetailPage {
  readonly id = input.required<string>();

  private readonly db = inject(DbService);
  private readonly reports = inject(ReportService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly kindLabel = VEHICLE_KIND;
  protected readonly statusLabel = VEHICLE_STATUS;
  protected readonly roleLabel = EMPLOYEE_ROLE;
  protected readonly boreType = BORE_TYPE;

  protected readonly range = signal<DateRange>(monthRange(0));
  protected readonly vehicle = computed(() => this.db.vehicles.get(this.id()));
  protected readonly summary = computed(() => this.reports.vehicleSummary(this.id(), this.range()));

  protected readonly bills = computed(() =>
    this.db.bills
      .all()
      .filter((b) => b.vehicleId === this.id() && inRange(b.date, this.range()))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8),
  );

  protected readonly fuel = computed(() =>
    this.db.fuel
      .all()
      .filter((f) => f.vehicleId === this.id() && inRange(f.date, this.range()))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8),
  );

  protected readonly crew = computed(() =>
    this.db.employees.all().filter((e) => e.vehicleId === this.id() && e.active),
  );

  constructor() {
    addIcons({
      createOutline,
      trashOutline,
      waterOutline,
      removeCircleOutline,
      receiptOutline,
      peopleOutline,
      trendingUpOutline,
    });
  }

  protected async remove(): Promise<void> {
    const v = this.vehicle();
    if (!v) return;
    const used =
      this.db.bills.all().some((b) => b.vehicleId === v.id) ||
      this.db.fuel.all().some((f) => f.vehicleId === v.id) ||
      this.db.transactions.all().some((t) => t.vehicleId === v.id);
    if (used) {
      await this.ui.toast(
        `${v.name} has bills, diesel or expenses recorded, so it can’t be deleted. Mark it idle instead.`,
        'danger',
      );
      return;
    }
    const ok = await this.ui.confirm({
      header: `Delete ${v.name}?`,
      message: 'This cannot be undone.',
      okText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    for (const e of this.db.employees.all().filter((x) => x.vehicleId === v.id))
      this.db.employees.update(e.id, { vehicleId: undefined });
    for (const w of this.db.warehouses.all().filter((x) => x.vehicleId === v.id))
      this.db.warehouses.update(w.id, { vehicleId: undefined });
    this.db.vehicles.remove(v.id);
    await this.ui.toast(`${v.name} deleted`, 'medium');
    await this.router.navigateByUrl('/vehicles', { replaceUrl: true });
  }
}
