import { computed, inject, Injectable } from '@angular/core';

import { DbService } from '../data/db.service';
import type { FuelEntry, ID, NewEntity } from '../models';

@Injectable({ providedIn: 'root' })
export class FuelService {
  private readonly db = inject(DbService);

  readonly entries = computed(() => [...this.db.fuel.all()].sort((a, b) => b.date.localeCompare(a.date)));

  /**
   * Company diesel paid on the spot also writes the matching expense, so the
   * cash book and the fuel log never disagree. Diesel bought on credit is owed
   * to the bunk instead (see LedgerService).
   */
  save(data: NewEntity<FuelEntry>, id?: ID): FuelEntry {
    const entry = id ? this.db.fuel.update(id, data) : this.db.fuel.add(data);
    const existing = this.db.transactions.all().find((t) => t.refType === 'fuel' && t.refId === entry.id);

    if (entry.source === 'company' && entry.paidFromAccountId) {
      const txn = {
        date: entry.date,
        kind: 'out' as const,
        amount: entry.amount,
        accountId: entry.paidFromAccountId,
        category: 'Diesel',
        vehicleId: entry.vehicleId,
        refType: 'fuel' as const,
        refId: entry.id,
        note: `${entry.litres} L diesel`,
      };
      if (existing) this.db.transactions.update(existing.id, txn);
      else this.db.transactions.add(txn);
    } else if (existing) {
      this.db.transactions.remove(existing.id);
    }
    return entry;
  }

  remove(id: ID): void {
    this.db.transactions.removeWhere((t) => t.refType === 'fuel' && t.refId === id);
    this.db.fuel.remove(id);
  }
}
