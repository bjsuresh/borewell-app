import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';

export type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral' | 'accent';

/** KPI tile: icon, label, headline value, optional hint line. */
@Component({
  selector: 'app-stat-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  host: { '[class]': "'stat-card tone-' + tone()" },
  template: `
    @if (icon()) {
      <span class="stat-icon" aria-hidden="true"><ion-icon [name]="icon()" /></span>
    }
    <span class="stat-label">{{ label() }}</span>
    <strong class="stat-value">{{ value() }}</strong>
    @if (hint()) {
      <span class="stat-hint">{{ hint() }}</span>
    }
  `,
})
export class StatCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly icon = input<string>();
  readonly hint = input<string>();
  readonly tone = input<Tone>('neutral');
}
