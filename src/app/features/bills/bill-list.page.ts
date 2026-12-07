import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonSearchbar,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, arrowDownOutline, receiptOutline, timeOutline, trendingUpOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { DateRange } from '../../core/models';
import { BillService, type BillStatus } from '../../core/services/bill.service';
import { inRange, monthRange, sum } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PeriodFilterComponent } from '../../shared/components/period-filter.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { BILL_STATUS, BILL_STATUS_TONE, BORE_TYPE } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

@Component({
  selector: 'app-bill-list-page',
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
    IonSearchbar,
    IonSelect,
    IonSelectOption,
    StatCardComponent,
    EmptyStateComponent,
    PeriodFilterComponent,
    InrPipe,
    NumPipe,
    DayPipe,
    LookupPipe,
  ],
  templateUrl: './bill-list.page.html',
  styles: '.row-title, .row-sub { display: block; } .row-title .tag { margin-left: 6px; vertical-align: 1px; }',
})
export class BillListPage {
  private readonly db = inject(DbService);
  protected readonly svc = inject(BillService);

  protected readonly boreType = BORE_TYPE;
  protected readonly statusLabel = BILL_STATUS;
  protected readonly statusTone = BILL_STATUS_TONE;
  protected readonly rigs = computed(() => this.db.vehicles.all().filter((v) => v.kind === 'rig'));

  protected readonly range = signal<DateRange>(monthRange(0));
  protected readonly query = signal('');
  protected readonly status = signal<BillStatus | 'all'>('all');
  protected readonly vehicleId = signal<string>('all');

  protected readonly statusChips: { key: BillStatus | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'due', label: 'Due' },
    { key: 'partial', label: 'Part paid' },
    { key: 'paid', label: 'Paid' },
  ];

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const st = this.status();
    const vid = this.vehicleId();
    const parties = this.db.parties.byId();
    return this.svc.bills().filter((b) => {
      if (!inRange(b.date, this.range())) return false;
      if (vid !== 'all' && b.vehicleId !== vid) return false;
      if (st !== 'all' && this.svc.status(b) !== st) return false;
      if (!q) return true;
      const hay = [b.billNo, b.place, parties.get(b.customerId)?.name, b.agentId ? parties.get(b.agentId)?.name : '']
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  });

  protected readonly totals = computed(() => {
    const rows = this.filtered();
    return {
      count: rows.length,
      feet: sum(rows, (b) => b.depthFt),
      billed: sum(rows, (b) => b.total),
      due: sum(rows, (b) => this.svc.balance(b)),
    };
  });

  constructor() {
    addIcons({ add, receiptOutline, arrowDownOutline, trendingUpOutline, timeOutline });
  }

  protected rigTag(vehicleId: string): string {
    const name = this.db.vehicles.get(vehicleId)?.name ?? '';
    const n = name.match(/\d+/)?.[0];
    return n ? `R${n}` : name.slice(0, 2).toUpperCase();
  }
}
