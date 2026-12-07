import { computed, inject, Injectable } from '@angular/core';

import { DbService } from '../data/db.service';
import type { ID, ISODate, NewEntity, Order } from '../models';
import { sum } from '../utils';

import { StockService } from './stock.service';

export type OrderDraft = Omit<NewEntity<Order>, 'orderNo' | 'total' | 'completedOn'>;

/**
 * Purchase orders bring stock in and are owed to the vendor once completed (received).
 * Sales orders send stock out and are owed by the customer once completed (delivered).
 */
@Injectable({ providedIn: 'root' })
export class OrderService {
  private readonly db = inject(DbService);
  private readonly stock = inject(StockService);

  readonly orders = computed(() =>
    [...this.db.orders.all()].sort((a, b) => b.date.localeCompare(a.date) || b.orderNo.localeCompare(a.orderNo)),
  );

  save(draft: OrderDraft, id?: ID): Order {
    const total = sum(draft.lines, (l) => l.qty * l.rate);
    if (id) {
      const order = this.db.orders.update(id, { ...draft, total });
      if (order.status === 'completed') this.postStock(order);
      return order;
    }
    return this.db.orders.add({ ...draft, total, orderNo: this.db.nextOrderNo(draft.kind) });
  }

  confirm(order: Order): Order {
    return this.db.orders.update(order.id, { status: 'confirmed' });
  }

  complete(order: Order, date: ISODate): Order {
    const done = this.db.orders.update(order.id, { status: 'completed', completedOn: date });
    this.postStock(done);
    return done;
  }

  cancel(order: Order): Order {
    this.stock.removeForRef('order', order.id);
    return this.db.orders.update(order.id, { status: 'cancelled', completedOn: undefined });
  }

  remove(id: ID): void {
    this.stock.removeForRef('order', id);
    this.db.orders.remove(id);
  }

  private postStock(order: Order): void {
    this.stock.removeForRef('order', order.id);
    for (const l of order.lines) {
      if (!l.itemId || !(l.qty > 0)) continue;
      this.stock.post({
        date: order.completedOn ?? order.date,
        kind: order.kind === 'purchase' ? 'in' : 'out',
        itemId: l.itemId,
        warehouseId: order.warehouseId,
        qty: l.qty,
        rate: l.rate,
        refType: 'order',
        refId: order.id,
        note: order.orderNo,
      });
    }
  }
}
