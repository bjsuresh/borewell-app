import { computed, inject, Injectable } from '@angular/core';

import { DbService } from '../data/db.service';
import type { Bill, ID, ISODate, NewEntity } from '../models';
import { computeBill } from '../utils';

import { StockService } from './stock.service';

/** What a form submits; the service fills the bill number and totals. */
export type BillDraft = Omit<NewEntity<Bill>, 'billNo' | 'drillingAmount' | 'total'>;

export type BillStatus = 'paid' | 'partial' | 'due';

@Injectable({ providedIn: 'root' })
export class BillService {
  private readonly db = inject(DbService);
  private readonly stock = inject(StockService);

  /** Newest first. */
  readonly bills = computed(() =>
    [...this.db.bills.all()].sort((a, b) => b.date.localeCompare(a.date) || b.billNo.localeCompare(a.billNo)),
  );

  /** Receipts recorded directly against each bill. */
  private readonly directByBill = computed(() => {
    const m = new Map<ID, number>();
    for (const t of this.db.transactions.all()) {
      if (t.kind === 'in' && t.refType === 'bill' && t.refId) m.set(t.refId, (m.get(t.refId) ?? 0) + t.amount);
    }
    return m;
  });

  /**
   * Money received per bill: receipts recorded against the bill, plus lump-sum
   * receipts from the payer (not tied to any bill) applied to their opening
   * balance first and then to their bills oldest-first, the way agents settle up.
   */
  readonly receivedByBill = computed(() => {
    const m = new Map(this.directByBill());
    const lump = new Map<ID, number>();
    for (const t of this.db.transactions.all()) {
      if (t.kind === 'in' && !t.refType && t.partyId) lump.set(t.partyId, (lump.get(t.partyId) ?? 0) + t.amount);
    }
    if (!lump.size) return m;

    for (const p of this.db.parties.all()) {
      if (p.openingBalance > 0 && lump.has(p.id)) lump.set(p.id, Math.max(0, lump.get(p.id)! - p.openingBalance));
    }
    const oldestFirst = [...this.db.bills.all()].sort(
      (a, b) => a.date.localeCompare(b.date) || a.billNo.localeCompare(b.billNo),
    );
    for (const b of oldestFirst) {
      const payer = this.payerId(b);
      const left = lump.get(payer) ?? 0;
      const due = b.total - (m.get(b.id) ?? 0);
      if (left <= 0 || due <= 0) continue;
      const take = Math.min(due, left);
      m.set(b.id, (m.get(b.id) ?? 0) + take);
      lump.set(payer, left - take);
    }
    return m;
  });

  /** Part of a bill settled from the payer's lump-sum payments. */
  appliedFromLumpSum(bill: Bill): number {
    return this.received(bill) - (this.directByBill().get(bill.id) ?? 0);
  }

  received(bill: Bill): number {
    return this.receivedByBill().get(bill.id) ?? 0;
  }

  balance(bill: Bill): number {
    return Math.max(0, bill.total - this.received(bill));
  }

  status(bill: Bill): BillStatus {
    const r = this.received(bill);
    return r >= bill.total ? 'paid' : r > 0 ? 'partial' : 'due';
  }

  payerId(bill: Bill): ID {
    return bill.billTo === 'agent' && bill.agentId ? bill.agentId : bill.customerId;
  }

  /**
   * Create or update a bill and keep what hangs off it in step:
   * the agent-diesel fuel entry and the stock taken from the rig.
   */
  save(draft: BillDraft, id?: ID): Bill {
    const amounts = computeBill(draft);
    const data = { ...draft, drillingAmount: amounts.drillingAmount, total: amounts.total };
    const bill = id ? this.db.bills.update(id, data) : this.db.bills.add({ ...data, billNo: this.db.nextBillNo() });

    this.syncAgentFuel(bill);
    this.syncStock(bill);
    return bill;
  }

  receivePayment(bill: Bill, amount: number, accountId: ID, date: ISODate, note?: string): void {
    if (amount <= 0) return;
    this.db.transactions.add({
      date,
      kind: 'in',
      amount,
      accountId,
      category: 'Bill receipt',
      partyId: this.payerId(bill),
      vehicleId: bill.vehicleId,
      refType: 'bill',
      refId: bill.id,
      note: note || bill.billNo,
    });
  }

  remove(id: ID): void {
    this.db.fuel.removeWhere((f) => f.billId === id);
    this.stock.removeForRef('bill', id);
    this.db.transactions.removeWhere((t) => t.refType === 'bill' && t.refId === id);
    this.db.bills.remove(id);
  }

  private syncAgentFuel(bill: Bill): void {
    const existing = this.db.fuel.all().find((f) => f.billId === bill.id);
    if (bill.agentFuelLitres > 0 && bill.agentId) {
      const data = {
        date: bill.date,
        vehicleId: bill.vehicleId,
        source: 'agent' as const,
        litres: bill.agentFuelLitres,
        rate: bill.agentFuelRate,
        amount: bill.agentFuelLitres * bill.agentFuelRate,
        agentId: bill.agentId,
        billId: bill.id,
        notes: `For ${bill.billNo}`,
      };
      if (existing) this.db.fuel.update(existing.id, data);
      else this.db.fuel.add(data);
    } else if (existing) {
      this.db.fuel.remove(existing.id);
    }
  }

  private syncStock(bill: Bill): void {
    this.stock.removeForRef('bill', bill.id);
    const warehouseId = this.stock.warehouseForVehicle(bill.vehicleId);
    if (!warehouseId) return;
    for (const use of bill.stockUsed) {
      if (!use.itemId || !(use.qty > 0)) continue;
      this.stock.post({
        date: bill.date,
        kind: 'out',
        itemId: use.itemId,
        warehouseId,
        qty: use.qty,
        refType: 'bill',
        refId: bill.id,
        note: bill.billNo,
      });
    }
  }
}
