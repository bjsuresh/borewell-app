import { computed, inject, Injectable } from '@angular/core';

import { DbService } from '../data/db.service';
import type { ID, ISODate, NewEntity, Party, Transaction } from '../models';
import { sum } from '../utils';

export interface LedgerEntry {
  date: ISODate;
  label: string;
  /** Raises what the party owes us (bill, sale, our payment to them). */
  debit: number;
  /** Lowers it (their payment, purchase from them, agent diesel, commission). */
  credit: number;
  link?: string[];
}

/**
 * Money rules for the whole app.
 * Account balance = opening + in − out ± transfers.
 * Party balance  = Σ debit − Σ credit; positive means "to receive", negative "to pay".
 */
@Injectable({ providedIn: 'root' })
export class LedgerService {
  private readonly db = inject(DbService);

  readonly accountBalances = computed(() => {
    const m = new Map<ID, number>();
    const add = (id: ID | undefined, v: number) => id && m.set(id, (m.get(id) ?? 0) + v);
    for (const a of this.db.accounts.all()) m.set(a.id, a.openingBalance);
    for (const t of this.db.transactions.all()) {
      if (t.kind === 'in') add(t.accountId, t.amount);
      else if (t.kind === 'out') add(t.accountId, -t.amount);
      else {
        add(t.accountId, -t.amount);
        add(t.toAccountId, t.amount);
      }
    }
    return m;
  });

  readonly cashInHand = computed(() => sum([...this.accountBalances().values()], (v) => v));

  /** Every party's ledger, built once per data change. */
  readonly partyLedgers = computed(() => {
    const m = new Map<ID, LedgerEntry[]>();
    const push = (id: ID | undefined, e: LedgerEntry) => {
      if (!id) return;
      const list = m.get(id) ?? [];
      list.push(e);
      m.set(id, list);
    };

    for (const p of this.db.parties.all()) {
      if (p.openingBalance) {
        push(p.id, {
          // Empty date sorts before every real entry, so the opening line always comes first.
          date: '',
          label: 'Opening balance',
          debit: Math.max(0, p.openingBalance),
          credit: Math.max(0, -p.openingBalance),
        });
      }
    }

    for (const b of this.db.bills.all()) {
      const payer = b.billTo === 'agent' && b.agentId ? b.agentId : b.customerId;
      push(payer, {
        date: b.date,
        label: `Bill ${b.billNo} · ${b.depthFt} ft`,
        debit: b.total,
        credit: 0,
        link: ['/bills', b.id],
      });
      if (b.billTo === 'customer' && b.agentId && b.agentCommission > 0) {
        push(b.agentId, {
          date: b.date,
          label: `Commission on ${b.billNo}`,
          debit: 0,
          credit: b.agentCommission,
          link: ['/bills', b.id],
        });
      }
    }

    for (const inv of this.db.invoices.all()) {
      push(inv.customerId, {
        date: inv.date,
        label: `Invoice ${inv.invoiceNo}`,
        debit: inv.total,
        credit: 0,
        link: ['/billing/invoices', inv.id],
      });
    }

    for (const f of this.db.fuel.all()) {
      if (f.source === 'company' && f.vendorId && !f.paidFromAccountId) {
        push(f.vendorId, { date: f.date, label: `Diesel ${f.litres} L on credit`, debit: 0, credit: f.amount });
      }
      // Agent diesel tied to a bill is already netted off that bill's total.
      if (f.source === 'agent' && f.agentId && !f.billId) {
        push(f.agentId, { date: f.date, label: `Diesel supplied ${f.litres} L`, debit: 0, credit: f.amount });
      }
    }

    for (const o of this.db.orders.all()) {
      if (o.status !== 'completed') continue;
      const e = {
        date: o.completedOn ?? o.date,
        label: `${o.kind === 'purchase' ? 'Purchase' : 'Sale'} ${o.orderNo}`,
        link: ['/orders', o.id],
      };
      push(
        o.partyId,
        o.kind === 'purchase' ? { ...e, debit: 0, credit: o.total } : { ...e, debit: o.total, credit: 0 },
      );
    }

    for (const t of this.db.transactions.all()) {
      if (!t.partyId || t.kind === 'transfer') continue;
      const label = t.kind === 'in' ? `Received · ${t.category}` : `Paid · ${t.category}`;
      push(t.partyId, {
        date: t.date,
        label: t.note ? `${label} · ${t.note}` : label,
        debit: t.kind === 'out' ? t.amount : 0,
        credit: t.kind === 'in' ? t.amount : 0,
      });
    }

    for (const list of m.values()) list.sort((a, b) => a.date.localeCompare(b.date));
    return m;
  });

  readonly partyBalances = computed(() => {
    const m = new Map<ID, number>();
    for (const [id, entries] of this.partyLedgers())
      m.set(
        id,
        sum(entries, (e) => e.debit - e.credit),
      );
    return m;
  });

  readonly totalReceivable = computed(() => sum([...this.partyBalances().values()], (v) => Math.max(0, v)));
  readonly totalPayable = computed(() => sum([...this.partyBalances().values()], (v) => Math.max(0, -v)));

  balanceOf(party: Party | ID | undefined): number {
    const id = typeof party === 'string' ? party : party?.id;
    return id ? (this.partyBalances().get(id) ?? 0) : 0;
  }

  /* ---------- transactions ---------- */

  addTxn(data: NewEntity<Transaction>): Transaction {
    return this.db.transactions.add(data);
  }

  updateTxn(id: ID, patch: Partial<NewEntity<Transaction>>): Transaction {
    return this.db.transactions.update(id, patch);
  }

  removeTxn(id: ID): void {
    this.db.transactions.remove(id);
  }
}
