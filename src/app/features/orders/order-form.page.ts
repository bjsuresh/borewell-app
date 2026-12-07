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
import { add, closeCircleOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { ID, Order, OrderKind, OrderLine, OrderStatus, Party } from '../../core/models';
import { OrderService } from '../../core/services/order.service';
import { StockService } from '../../core/services/stock.service';
import { UiService } from '../../core/services/ui.service';
import { sum, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PARTY_KIND } from '../../shared/labels';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';

interface FormModel {
  kind: OrderKind;
  date: string;
  partyId: ID;
  warehouseId: ID;
  lines: { itemId: ID; qty: number | null; rate: number | null }[];
  notes: string;
}

@Component({
  selector: 'app-order-form-page',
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
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    EmptyStateComponent,
    InrPipe,
    NumPipe,
  ],
  templateUrl: './order-form.page.html',
  styleUrl: './order-form.page.scss',
})
export class OrderFormPage implements OnInit {
  /** Route `:id/edit`. */
  readonly id = input<string>();
  /** Query `?kind=purchase|sales` for new orders. */
  readonly kind = input<string>();

  private readonly db = inject(DbService);
  private readonly svc = inject(OrderService);
  private readonly stock = inject(StockService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly partyKind = PARTY_KIND;
  protected readonly items = computed(() => [...this.db.items.all()].sort((a, b) => a.name.localeCompare(b.name)));
  protected readonly stores = this.db.warehouses.all;
  private readonly vendors = computed(() =>
    this.byName(this.db.parties.all().filter((p) => p.kind === 'vendor' || p.kind === 'partner')),
  );
  private readonly buyers = computed(() =>
    this.byName(this.db.parties.all().filter((p) => p.kind === 'customer' || p.kind === 'agent')),
  );

  protected readonly editing = signal<Order | undefined>(undefined);
  /** Completed or cancelled orders are read-only: their stock and ledger entries are settled. */
  protected readonly locked = computed(() => {
    const o = this.editing();
    return !!o && (o.status === 'completed' || o.status === 'cancelled');
  });
  protected m!: FormModel;

  constructor() {
    addIcons({ add, closeCircleOutline });
  }

  ngOnInit(): void {
    const o = this.db.orders.get(this.id());
    this.editing.set(o);
    this.m = o
      ? {
          kind: o.kind,
          date: o.date,
          partyId: o.partyId,
          warehouseId: o.warehouseId,
          lines: o.lines.map((l) => ({ ...l })),
          notes: o.notes ?? '',
        }
      : {
          kind: this.kind() === 'sales' ? 'sales' : 'purchase',
          date: today(),
          partyId: '',
          warehouseId: this.stock.warehouseForVehicle(undefined) ?? '',
          lines: [{ itemId: '', qty: null, rate: null }],
          notes: '',
        };
  }

  /* ---------- derived ---------- */

  protected get parties(): Party[] {
    return this.m.kind === 'purchase' ? this.vendors() : this.buyers();
  }

  protected get total(): number {
    return sum(this.m.lines, (l) => (Number(l.qty) || 0) * (Number(l.rate) || 0));
  }

  protected lineAmount(l: FormModel['lines'][number]): number {
    return (Number(l.qty) || 0) * (Number(l.rate) || 0);
  }

  protected unitOf(itemId: ID): string {
    return this.db.items.get(itemId)?.unit ?? '';
  }

  protected inStock(itemId: ID): number {
    return itemId && this.m.warehouseId ? this.stock.qty(itemId, this.m.warehouseId) : 0;
  }

  /* ---------- reactions ---------- */

  protected onKind(kind: OrderKind): void {
    if (kind === this.m.kind) return;
    this.m.kind = kind;
    this.m.partyId = '';
    for (const l of this.m.lines) l.rate = this.defaultRate(l.itemId);
  }

  protected onItem(line: FormModel['lines'][number], itemId: ID): void {
    line.itemId = itemId;
    line.rate = this.defaultRate(itemId);
    if (!line.qty) line.qty = 1;
  }

  protected addLine(): void {
    this.m.lines.push({ itemId: '', qty: null, rate: null });
  }

  protected removeLine(i: number): void {
    this.m.lines.splice(i, 1);
  }

  private defaultRate(itemId: ID): number | null {
    const item = this.db.items.get(itemId);
    if (!item) return null;
    return this.m.kind === 'purchase' ? item.cost : item.price;
  }

  /* ---------- save ---------- */

  /** `status` decides draft vs confirmed for new/draft orders; confirmed orders keep their status. */
  protected async save(status?: OrderStatus): Promise<void> {
    if (this.locked()) return;
    const m = this.m;
    if (!m.partyId) return this.ui.toast(m.kind === 'purchase' ? 'Choose the vendor' : 'Choose the customer', 'danger');
    if (!m.warehouseId) return this.ui.toast('Choose the store', 'danger');

    const lines: OrderLine[] = m.lines
      .filter((l) => l.itemId && (Number(l.qty) || 0) > 0)
      .map((l) => ({ itemId: l.itemId, qty: Number(l.qty), rate: Number(l.rate) || 0 }));
    if (!lines.length) return this.ui.toast('Add at least one item with a quantity', 'danger');

    const existing = this.editing();
    const nextStatus: OrderStatus = existing?.status === 'confirmed' ? 'confirmed' : (status ?? 'confirmed');
    const order = this.svc.save(
      {
        kind: m.kind,
        date: m.date,
        partyId: m.partyId,
        warehouseId: m.warehouseId,
        lines,
        status: nextStatus,
        notes: m.notes.trim() || undefined,
      },
      existing?.id,
    );
    await this.ui.toast(
      existing
        ? `${order.orderNo} updated`
        : `${order.orderNo} ${nextStatus === 'draft' ? 'saved as draft' : 'confirmed'}`,
    );
    await this.router.navigate(['/orders', order.id], { replaceUrl: true });
  }

  private byName<T extends { name: string }>(rows: T[]): T[] {
    return [...rows].sort((a, b) => a.name.localeCompare(b.name));
  }
}
