import { ChangeDetectionStrategy, Component, linkedSignal, model } from '@angular/core';

import type { DateRange } from '../../core/models';
import { financialYearRange, monthRange, today } from '../../core/utils';

export type PeriodKey = 'month' | 'last' | 'fy' | 'all' | 'custom';

export function periodRange(key: PeriodKey): DateRange {
  switch (key) {
    case 'month':
      return monthRange(0);
    case 'last':
      return monthRange(-1);
    case 'fy':
      return financialYearRange();
    case 'all':
    case 'custom':
      return { from: '2000-01-01', to: '2999-12-31' };
  }
}

function keyFor(r: DateRange): PeriodKey {
  const keys: PeriodKey[] = ['month', 'last', 'fy', 'all'];
  return keys.find((k) => sameRange(periodRange(k), r)) ?? 'custom';
}

const sameRange = (a: DateRange, b: DateRange): boolean => a.from === b.from && a.to === b.to;

/** Chip row choosing a date range: `<app-period-filter [(range)]="range" />` */
@Component({
  selector: 'app-period-filter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="chip-row" role="group" aria-label="Period">
      @for (o of options; track o.key) {
        <button
          type="button"
          class="chip"
          [class.chip--on]="key() === o.key"
          [attr.aria-pressed]="key() === o.key"
          (click)="choose(o.key)"
        >
          {{ o.label }}
        </button>
      }
    </div>
    @if (key() === 'custom') {
      <div class="custom-range">
        <label>
          From
          <input type="date" [value]="range().from" (change)="setFrom($any($event.target).value)" />
        </label>
        <label>
          To
          <input type="date" [value]="range().to" (change)="setTo($any($event.target).value)" />
        </label>
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .custom-range {
      display: flex;
      gap: 12px;
      margin-top: 10px;
      flex-wrap: wrap;
    }
    label {
      display: grid;
      gap: 4px;
      font-size: 12px;
      color: var(--bt-text-2);
    }
    input {
      font: inherit;
      color: var(--bt-text);
      background: var(--bt-surface);
      border: 1px solid var(--bt-border);
      border-radius: 10px;
      padding: 8px 10px;
    }
  `,
})
export class PeriodFilterComponent {
  readonly range = model<DateRange>(monthRange(0));
  /** The chip for the range the page starts with (or sets); stays on Custom once chosen. */
  protected readonly key = linkedSignal<DateRange, PeriodKey>({
    source: this.range,
    computation: (r, prev) => (prev?.value === 'custom' ? 'custom' : keyFor(r)),
  });

  protected readonly options: { key: PeriodKey; label: string }[] = [
    { key: 'month', label: 'This month' },
    { key: 'last', label: 'Last month' },
    { key: 'fy', label: 'This FY' },
    { key: 'all', label: 'All time' },
    { key: 'custom', label: 'Custom' },
  ];

  protected choose(key: PeriodKey): void {
    this.key.set(key);
    this.range.set(key === 'custom' ? { from: monthRange(0).from, to: today() } : periodRange(key));
  }

  protected setFrom(from: string): void {
    if (from) this.range.set({ ...this.range(), from });
  }

  protected setTo(to: string): void {
    if (to) this.range.set({ ...this.range(), to });
  }
}
