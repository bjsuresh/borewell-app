import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, businessOutline, personOutline, speedometerOutline, waterOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { DateRange, FuelEntry, FuelSource } from '../../core/models';
import { FuelService } from '../../core/services/fuel.service';
import { inRange, monthRange, round2, sum } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PeriodFilterComponent } from '../../shared/components/period-filter.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

@Component({
  selector: 'app-fuel-list-page',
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
    IonSelect,
    IonSelectOption,
    StatCardComponent,
    EmptyStateComponent,
    PeriodFilterComponent,
    InrPipe,
    NumPipe,
    LookupPipe,
    DayPipe,
  ],
  templateUrl: './fuel-list.page.html',
  styles: '.row-title, .row-sub { display: block; } .row-sub .tag { margin-left: 4px; }',
})
export class FuelListPage {
  private readonly db = inject(DbService);
  private readonly svc = inject(FuelService);

  protected readonly vehicles = this.db.vehicles.all;
  protected readonly range = signal<DateRange>(monthRange(0));
  protected readonly source = signal<FuelSource | 'all'>('all');
  protected readonly vehicleId = signal<string>('all');

  protected readonly sourceChips: { key: FuelSource | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'company', label: 'Company' },
    { key: 'agent', label: 'Agent' },
  ];

  /** Period and vehicle applied; source chip not applied (KPIs show both sides). */
  private readonly inPeriod = computed(() => {
    const vid = this.vehicleId();
    return this.svc.entries().filter((f) => inRange(f.date, this.range()) && (vid === 'all' || f.vehicleId === vid));
  });

  protected readonly filtered = computed(() => {
    const src = this.source();
    return this.inPeriod().filter((f) => src === 'all' || f.source === src);
  });

  protected readonly kpi = computed(() => {
    const rows = this.inPeriod();
    const company = rows.filter((f) => f.source === 'company');
    const agent = rows.filter((f) => f.source === 'agent');
    const litres = sum(rows, (f) => f.litres);
    const amount = sum(rows, (f) => f.amount);
    return {
      companyLitres: sum(company, (f) => f.litres),
      companyAmount: sum(company, (f) => f.amount),
      agentLitres: sum(agent, (f) => f.litres),
      agentAmount: sum(agent, (f) => f.amount),
      avgRate: litres ? round2(amount / litres) : 0,
    };
  });

  constructor() {
    addIcons({ add, waterOutline, businessOutline, personOutline, speedometerOutline });
  }

  protected billNo(f: FuelEntry): string {
    return this.db.bills.get(f.billId)?.billNo ?? 'bill';
  }

  protected link(f: FuelEntry): string[] {
    return f.billId ? ['/bills', f.billId] : ['/fuel', f.id, 'edit'];
  }
}
