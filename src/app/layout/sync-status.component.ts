import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, cloudDoneOutline, cloudOfflineOutline, syncOutline } from 'ionicons/icons';

import { SyncService } from '../core/cloud/sync.service';

/** One line saying whether this device and the server agree. Tap to sync now. */
@Component({
  selector: 'app-sync-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  template: `
    <button type="button" class="sync" [attr.data-state]="view().tone" (click)="now()" title="Sync now">
      <ion-icon [name]="view().icon" aria-hidden="true" />
      <span aria-live="polite">{{ view().text }}</span>
    </button>
  `,
  styles: `
    .sync {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      min-height: 36px;
      padding: 6px 14px;
      border: 0;
      background: none;
      color: var(--bt-text-3);
      font: inherit;
      font-size: 12.5px;
      text-align: start;
      cursor: pointer;
    }
    ion-icon {
      flex: none;
      font-size: 16px;
    }
    .sync[data-state='ok'] ion-icon {
      color: var(--ion-color-success);
    }
    .sync[data-state='wait'] ion-icon {
      color: var(--ion-color-warning-shade);
    }
    .sync[data-state='bad'] {
      color: var(--ion-color-danger);
    }
  `,
})
export class SyncStatusComponent {
  private readonly sync = inject(SyncService);

  protected readonly view = computed(() => {
    const n = this.sync.pending();
    const waiting = n === 1 ? '1 change waiting' : `${n} changes waiting`;
    switch (this.sync.state()) {
      case 'syncing':
        return this.sync.slow()
          ? { tone: 'wait', icon: 'sync-outline', text: 'Starting the server, about a minute…' }
          : {
              tone: n ? 'wait' : 'ok',
              icon: 'sync-outline',
              text: n ? `Sending ${waiting.replace(' waiting', '')}…` : 'Checking…',
            };
      case 'offline':
        return {
          tone: 'wait',
          icon: 'cloud-offline-outline',
          text: n ? `Offline · ${waiting}` : 'Offline · working from this device',
        };
      case 'error':
        return { tone: 'bad', icon: 'alert-circle-outline', text: 'Sync problem · tap to try again' };
      default:
        return n
          ? { tone: 'wait', icon: 'sync-outline', text: waiting }
          : { tone: 'ok', icon: 'cloud-done-outline', text: 'All changes saved' };
    }
  });

  constructor() {
    addIcons({ alertCircleOutline, cloudDoneOutline, cloudOfflineOutline, syncOutline });
  }

  protected now(): void {
    // The outcome shows in the line itself.
    this.sync.now().catch(() => undefined);
  }
}
