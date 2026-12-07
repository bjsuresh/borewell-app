import { inject, Pipe, type PipeTransform } from '@angular/core';

import { DbService } from '../../core/data/db.service';

type Source = 'vehicles' | 'parties' | 'employees' | 'items' | 'accounts' | 'warehouses';

/**
 * Turns an id into a display name: `{{ bill.vehicleId | lookup: 'vehicles' }}`.
 * Impure so renamed records show their new name straight away; it only does a map lookup.
 */
@Pipe({ name: 'lookup', pure: false })
export class LookupPipe implements PipeTransform {
  private readonly db = inject(DbService);

  transform(id: string | null | undefined, source: Source, fallback = '—'): string {
    if (!id) return fallback;
    const rec = this.db[source].get(id) as { name?: string } | undefined;
    return rec?.name ?? fallback;
  }
}
