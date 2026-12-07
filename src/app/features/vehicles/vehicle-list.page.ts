import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, busOutline, buildOutline, constructOutline, speedometerOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { VehicleKind } from '../../core/models';
import { ReportService } from '../../core/services/report.service';
import { monthLabel, monthRange } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { VEHICLE_KIND, VEHICLE_STATUS } from '../../shared/labels';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';

const KIND_ICON: Record<VehicleKind, string> = {
  rig: 'construct-outline',
  compressor: 'speedometer-outline',
  support: 'bus-outline',
};

@Component({
  selector: 'app-vehicle-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    StatCardComponent,
    EmptyStateComponent,
    InrPipe,
    NumPipe,
  ],
  templateUrl: './vehicle-list.page.html',
  styleUrl: './vehicle-list.page.scss',
})
export class VehicleListPage {
  private readonly db = inject(DbService);
  private readonly reports = inject(ReportService);

  protected readonly kindLabel = VEHICLE_KIND;
  protected readonly statusLabel = VEHICLE_STATUS;
  protected readonly kindIcon = KIND_ICON;
  protected readonly monthName = monthLabel(monthRange(0).from.slice(0, 7), 'long');

  /** Rigs first, then compressors, then support vehicles. */
  protected readonly cards = computed(() => {
    const order: VehicleKind[] = ['rig', 'compressor', 'support'];
    return this.reports
      .vehicleSummaries(monthRange(0))
      .sort(
        (a, b) =>
          order.indexOf(a.vehicle.kind) - order.indexOf(b.vehicle.kind) || a.vehicle.name.localeCompare(b.vehicle.name),
      );
  });

  protected readonly counts = computed(() => {
    const all = this.db.vehicles.all();
    return {
      total: all.length,
      rigs: all.filter((v) => v.kind === 'rig').length,
      working: all.filter((v) => v.status === 'active').length,
      repair: all.filter((v) => v.status === 'repair').length,
    };
  });

  constructor() {
    addIcons({ add, busOutline, buildOutline, constructOutline, speedometerOutline });
  }
}
