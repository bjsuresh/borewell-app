import { ChangeDetectionStrategy, Component, inject, input, type OnInit } from '@angular/core';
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
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { DbService } from '../../core/data/db.service';
import type { ID, Item, StockTxnKind } from '../../core/models';
import { StockService } from '../../core/services/stock.service';
import { UiService } from '../../core/services/ui.service';
import { formatNumber, today } from '../../core/utils';
import { STOCK_TXN_KIND } from '../../shared/labels';
import { NumPipe } from '../../shared/pipes/inr.pipe';

interface FormModel {
  kind: StockTxnKind;
  date: string;
  itemId: ID;
  warehouseId: ID;
  toWarehouseId: ID;
  qty: number | null;
  rate: number | null;
  note: string;
}

const KINDS: StockTxnKind[] = ['in', 'out', 'transfer', 'adjust'];

@Component({
  selector: 'app-stock-move-page',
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
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    NumPipe,
  ],
  templateUrl: './stock-move.page.html',
  styleUrl: './inventory-form.scss',
})
export class StockMovePage implements OnInit {
  /** Optional query params: `?itemId=…&kind=in|out|transfer|adjust`. */
  readonly itemId = input<string>();
  readonly kind = input<string>();

  private readonly db = inject(DbService);
  private readonly stock = inject(StockService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly kindLabel = STOCK_TXN_KIND;
  protected readonly kinds = KINDS;
  protected readonly items = this.db.items.all;
  protected readonly stores = this.db.warehouses.all;
  protected m!: FormModel;

  ngOnInit(): void {
    const kind = KINDS.includes(this.kind() as StockTxnKind) ? (this.kind() as StockTxnKind) : 'in';
    const itemId = this.db.items.get(this.itemId())?.id ?? '';
    const main = this.stock.warehouseForVehicle(undefined) ?? '';
    this.m = {
      kind,
      date: today(),
      itemId,
      warehouseId: main,
      toWarehouseId: this.stores().find((w) => w.id !== main)?.id ?? '',
      qty: null,
      rate: this.db.items.get(itemId)?.cost ?? null,
      note: '',
    };
  }

  /* ---------- live preview ---------- */

  protected get item(): Item | undefined {
    return this.db.items.get(this.m.itemId);
  }

  protected get current(): number {
    return this.m.itemId && this.m.warehouseId ? this.stock.qty(this.m.itemId, this.m.warehouseId) : 0;
  }

  protected get after(): number {
    const q = Number(this.m.qty) || 0;
    switch (this.m.kind) {
      case 'in':
      case 'adjust':
        return this.current + q;
      case 'out':
      case 'transfer':
        return this.current - q;
    }
  }

  protected get title(): string {
    return { in: 'Stock in', out: 'Stock out', transfer: 'Transfer stock', adjust: 'Adjust stock' }[this.m.kind];
  }

  protected onItem(id: ID): void {
    this.m.itemId = id;
    if (this.m.kind === 'in') this.m.rate = this.db.items.get(id)?.cost ?? this.m.rate;
  }

  protected onKind(kind: StockTxnKind): void {
    this.m.kind = kind;
    if (kind === 'in' && !this.m.rate) this.m.rate = this.item?.cost ?? null;
  }

  /* ---------- save ---------- */

  protected async save(): Promise<void> {
    const m = this.m;
    const qty = Number(m.qty) || 0;
    const item = this.item;
    if (!item) return this.ui.toast('Choose an item', 'danger');
    if (!m.warehouseId) return this.ui.toast('Choose a store', 'danger');
    if (m.kind === 'adjust' ? qty === 0 : qty <= 0) return this.ui.toast('Enter a quantity', 'danger');
    if (m.kind === 'transfer' && (!m.toWarehouseId || m.toWarehouseId === m.warehouseId)) {
      return this.ui.toast('Choose a different store to move it to', 'danger');
    }

    if ((m.kind === 'out' || m.kind === 'transfer' || m.kind === 'adjust') && this.after < 0) {
      const ok = await this.ui.confirm({
        header: 'Not enough stock',
        message: `Only ${formatNumber(this.current)} ${item.unit} recorded in this store. Saving leaves it at ${formatNumber(this.after)} ${item.unit}. Save anyway?`,
        okText: 'Save anyway',
      });
      if (!ok) return;
    }

    const rate = m.kind === 'in' ? Number(m.rate) || undefined : undefined;
    this.stock.post({
      date: m.date,
      kind: m.kind,
      itemId: item.id,
      warehouseId: m.warehouseId,
      toWarehouseId: m.kind === 'transfer' ? m.toWarehouseId : undefined,
      qty,
      rate,
      note: m.note.trim() || undefined,
    });
    // A purchase price becomes the item's current cost, which values stock.
    if (rate && rate !== item.cost) this.db.items.update(item.id, { cost: rate });

    await this.ui.toast(`${this.title}: ${formatNumber(Math.abs(qty))} ${item.unit} ${item.name}`);
    await this.router.navigate(['/inventory/items', item.id], { replaceUrl: true });
  }
}
