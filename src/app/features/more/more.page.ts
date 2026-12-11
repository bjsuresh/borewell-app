import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForward } from 'ionicons/icons';

import { AuthService } from '../../core/services/auth.service';
import { navFor } from '../../layout/nav';

/** Mobile hub listing every module (the sidebar does this job on desktop). */
@Component({
  selector: 'app-more-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonIcon, RouterLink],
  template: `
    <ion-header class="bt-header">
      <ion-toolbar>
        <ion-title>All modules</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="page-wrap narrow">
        @for (g of groups(); track g.title) {
          <p class="section-label">{{ g.title }}</p>
          <div class="panel flush">
            @for (l of g.links; track l.url) {
              <a class="row" [routerLink]="l.url">
                <span class="avatar"><ion-icon [name]="l.icon" aria-hidden="true" /></span>
                <span class="row-main">
                  <span class="row-title">{{ l.label }}</span>
                  <span class="row-sub">{{ l.hint }}</span>
                </span>
                <ion-icon name="chevron-forward" class="muted" aria-hidden="true" />
              </a>
            }
          </div>
        }
      </div>
    </ion-content>
  `,
  styles: '.row-title, .row-sub { display: block; }',
})
export class MorePage {
  private readonly auth = inject(AuthService);
  protected readonly groups = computed(() => navFor(this.auth.isOffice()));

  constructor() {
    addIcons({ chevronForward });
  }
}
