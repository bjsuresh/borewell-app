import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';

/** Friendly placeholder for empty lists. Put an action button inside it. */
@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  host: { class: 'empty-state' },
  template: `
    <span class="empty-icon" aria-hidden="true"><ion-icon [name]="icon()" /></span>
    <h3>{{ title() }}</h3>
    @if (message()) {
      <p>{{ message() }}</p>
    }
    <ng-content />
  `,
})
export class EmptyStateComponent {
  readonly icon = input('file-tray-outline');
  readonly title = input.required<string>();
  readonly message = input<string>();
}
