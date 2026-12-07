import { Pipe, type PipeTransform } from '@angular/core';

const rupee = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `{{ 474.98 | rupee }}` → ₹474.98 — paise kept, as tax documents need (the shared `inr` pipe rounds to the rupee). */
@Pipe({ name: 'rupee' })
export class RupeePipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return rupee.format(value ?? 0);
  }
}
