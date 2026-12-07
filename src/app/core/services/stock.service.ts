import { computed, inject, Injectable } from '@angular/core';

import { DbService } from '../data/db.service';
import type { ID, Item, NewEntity, StockTxn } from '../models';

/** Stock on hand = Σ in − Σ out, per item per warehouse; transfers move between them. */
@Injectable({ providedIn: 'root' })
export class StockService {
  private readonly db = inject(DbService);

  /** itemId → warehouseId → qty */
  readonly levels = computed(() => {
    const m = new Map<ID, Map<ID, number>>();
    const add = (itemId: ID, whId: ID | undefined, qty: number) => {
      if (!whId) return;
      const row = m.get(itemId) ?? new Map<ID, number>();
      row.set(whId, (row.get(whId) ?? 0) + qty);
      m.set(itemId, row);
    };
    for (const t of this.db.stockTxns.all()) {
      switch (t.kind) {
        case 'in':
        case 'adjust':
          add(t.itemId, t.warehouseId, t.qty);
          break;
        case 'out':
          add(t.itemId, t.warehouseId, -t.qty);
          break;
        case 'transfer':
          add(t.itemId, t.warehouseId, -t.qty);
          add(t.itemId, t.toWarehouseId, t.qty);
          break;
      }
    }
    return m;
  });

  readonly totals = computed(() => {
    const m = new Map<ID, number>();
    for (const [itemId, row] of this.levels())
      m.set(
        itemId,
        [...row.values()].reduce((a, b) => a + b, 0),
      );
    return m;
  });

  readonly lowStock = computed<Item[]>(() =>
    this.db.items.all().filter((i) => (this.totals().get(i.id) ?? 0) < i.minStock),
  );

  readonly stockValue = computed(() =>
    this.db.items.all().reduce((s, i) => s + (this.totals().get(i.id) ?? 0) * i.cost, 0),
  );

  qty(itemId: ID, warehouseId?: ID): number {
    return warehouseId ? (this.levels().get(itemId)?.get(warehouseId) ?? 0) : (this.totals().get(itemId) ?? 0);
  }

  /** The store a vehicle draws from: its own, else the first (main) one. */
  warehouseForVehicle(vehicleId: ID | undefined): ID | undefined {
    const all = this.db.warehouses.all();
    return (all.find((w) => w.vehicleId && w.vehicleId === vehicleId) ?? all.find((w) => !w.vehicleId) ?? all[0])?.id;
  }

  post(data: NewEntity<StockTxn>): StockTxn {
    return this.db.stockTxns.add(data);
  }

  remove(id: ID): void {
    this.db.stockTxns.remove(id);
  }

  removeForRef(refType: StockTxn['refType'], refId: ID): void {
    this.db.stockTxns.removeWhere((t) => t.refType === refType && t.refId === refId);
  }
}
