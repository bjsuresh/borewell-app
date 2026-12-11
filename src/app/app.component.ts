import { Component, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular';

import { SyncService } from './core/cloud/sync.service';
import { ThemeService } from './core/services/theme.service';

@Component({
  selector: 'app-root',
  imports: [IonApp, IonRouterOutlet],
  template: `
    <ion-app>
      <ion-router-outlet />
    </ion-app>
  `,
})
export class AppComponent {
  // Instantiated at start-up so the saved light/dark choice applies before first paint of pages.
  private readonly theme = inject(ThemeService);
  // Listens for changes to send from the very first write.
  private readonly sync = inject(SyncService);
}
