import { ChangeDetectionStrategy, Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, cartOutline, checkmarkCircleOutline, documentTextOutline, timeOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { OrderKind, OrderStatus } from '../../core/models';
import { OrderService } from '../../core/services/order.service';
import { sum } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { ORDER_STATUS } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

import { ORDER_STATUS_TONE, statusText } from './orders.ui';

@Component({
  selector: 'app-order-list-page',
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
    IonSegment,
    IonSegmentButton,
    StatCardComponent,
    EmptyStateComponent,
    InrPipe,
    LookupPipe,
    DayPipe,
  ],
  templateUrl: './order-list.page.html',
  styles: '.row-title, .row-sub { display: block; } .tabs { max-width: 360px; }',
})
export class OrderListPage implements OnInit {
  /** Optional `?kind=sales` to open on sales orders. */
  // eslint-disable-next-line @angular-eslint/no-input-rename -- `kind` is the query param; the name is taken by the kind signal.
  readonly kindParam = input<string>(undefined, { alias: 'kind' });

  private readonly db = inject(DbService);
  private readonly svc = inject(OrderService);

  protected readonly statusTone = ORDER_STATUS_TONE;
  protected readonly statusText = (o: Parameters<typeof statusText>[0]): string => statusText(o, ORDER_STATUS);

  protected readonly kind = signal<OrderKind>('purchase');
  protected readonly status = signal<OrderStatus | 'open' | 'all'>('all');
  protected readonly query = signal('');

  protected readonly statusChips: { key: OrderStatus | 'open' | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'open', label: 'Open' },
    { key: 'draft', label: 'Draft' },
    { key: 'confirmed', label: 'Confirmed' },
    { key: 'completed', label: 'Completed' },
    { key: 'cancelled', label: 'Cancelled' },
  ];

  private readonly ofKind = computed(() => this.svc.orders().filter((o) => o.kind === this.kind()));

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const st = this.status();
    const parties = this.db.parties.byId();
    return this.ofKind().filter((o) => {
      if (st === 'open' && o.status !== 'draft' && o.status !== 'confirmed') return false;
      if (st !== 'all' && st !== 'open' && o.status !== st) return false;
      if (!q) return true;
      return `${o.orderNo} ${parties.get(o.partyId)?.name ?? ''} ${o.notes ?? ''}`.toLowerCase().includes(q);
    });
  });

  protected readonly kpi = computed(() => {
    const rows = this.ofKind();
    const open = rows.filter((o) => o.status === 'draft' || o.status === 'confirmed');
    const done = rows.filter((o) => o.status === 'completed');
    return {
      openCount: open.length,
      openValue: sum(open, (o) => o.total),
      doneCount: done.length,
      doneValue: sum(done, (o) => o.total),
    };
  });

  constructor() {
    addIcons({ add, cartOutline, checkmarkCircleOutline, documentTextOutline, timeOutline });
  }

  ngOnInit(): void {
    if (this.kindParam() === 'sales') this.kind.set('sales');
  }

  protected setKind(value: unknown): void {
    this.kind.set(value === 'sales' ? 'sales' : 'purchase');
    this.status.set('all');
  }
}
