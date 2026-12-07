import { Pipe, type PipeTransform } from '@angular/core';

import { formatINR, formatINRCompact, formatNumber } from '../../core/utils';

/** `{{ amount | inr }}` → ₹1,23,456 · `{{ amount | inr: 'compact' }}` → ₹1.2 L */
@Pipe({ name: 'inr' })
export class InrPipe implements PipeTransform {
  transform(value: number | null | undefined, style: 'full' | 'compact' = 'full'): string {
    return style === 'compact' ? formatINRCompact(value) : formatINR(value);
  }
}

/** `{{ litres | num }}` → 1,250.5 */
@Pipe({ name: 'num' })
export class NumPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return formatNumber(value);
  }
}
