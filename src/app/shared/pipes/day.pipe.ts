import { Pipe, type PipeTransform } from '@angular/core';

import { parseISODate } from '../../core/utils';

const sameYear = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const otherYear = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** `{{ '2026-12-02' | day }}` → "2 Dec" (adds the year when it isn't this year). */
@Pipe({ name: 'day' })
export class DayPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    if (!value) return '';
    const d = parseISODate(value.slice(0, 10));
    return (d.getFullYear() === new Date().getFullYear() ? sameYear : otherYear).format(d);
  }
}
