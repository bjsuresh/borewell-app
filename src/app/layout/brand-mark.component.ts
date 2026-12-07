import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** App mark: a bore line dropping through ground strata into a water drop. */
@Component({
  selector: 'app-brand-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="#0e5a8a" />
      <path d="M6 13h28M6 19h28" stroke="#ffffff" stroke-opacity=".18" stroke-width="2" />
      <path d="M20 6v16" stroke="#f2a900" stroke-width="3.2" stroke-linecap="round" />
      <path d="M20 21c-3.3 4-5 6.6-5 8.6a5 5 0 0 0 10 0c0-2-1.7-4.6-5-8.6Z" fill="#7fd3ff" />
    </svg>
  `,
  styles: ':host { display: inline-flex; flex: none; }',
})
export class BrandMarkComponent {
  readonly size = input(40);
}
