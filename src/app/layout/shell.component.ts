import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import {
  IonContent,
  IonFooter,
  IonIcon,
  IonMenu,
  IonMenuToggle,
  IonRouterOutlet,
  IonSplitPane,
  MenuController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  barChartOutline,
  busOutline,
  calendarOutline,
  cartOutline,
  constructOutline,
  cubeOutline,
  documentTextOutline,
  ellipsisHorizontal,
  gridOutline,
  idCardOutline,
  layersOutline,
  logOutOutline,
  mapOutline,
  moonOutline,
  peopleOutline,
  receiptOutline,
  settingsOutline,
  shieldCheckmarkOutline,
  sunnyOutline,
  walletOutline,
  waterOutline,
} from 'ionicons/icons';
import { filter } from 'rxjs';

import { environment } from '../../environments/environment';
import { SyncService } from '../core/cloud/sync.service';
import { DbService } from '../core/data/db.service';
import { storageFull } from '../core/data/storage.adapter';
import { AuthService } from '../core/services/auth.service';
import { ThemeService } from '../core/services/theme.service';
import { UiService } from '../core/services/ui.service';

import { BrandMarkComponent } from './brand-mark.component';
import { navFor } from './nav';
import { signOut } from './sign-out';
import { SyncStatusComponent } from './sync-status.component';

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonSplitPane,
    IonMenu,
    IonContent,
    IonFooter,
    IonIcon,
    IonMenuToggle,
    IonRouterOutlet,
    RouterLink,
    RouterLinkActive,
    BrandMarkComponent,
    SyncStatusComponent,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly menu = inject(MenuController);
  private readonly theme = inject(ThemeService);
  protected readonly isDark = this.theme.isDark;
  private readonly db = inject(DbService);
  protected readonly sync = inject(SyncService);
  private readonly ui = inject(UiService);

  protected readonly appName = environment.appName;
  protected readonly office = this.auth.isOffice;
  protected readonly isDemo = this.auth.isDemo;
  protected readonly storageFull = storageFull;
  protected readonly offline = computed(
    () => this.sync.ready() && this.sync.enabled && this.sync.state() === 'offline',
  );
  protected readonly companyName = computed(() => this.auth.companyName() || this.db.settings().company.name);
  protected readonly home = computed(() => (this.office() ? '/dashboard' : '/jobs'));
  protected readonly groups = computed(() => navFor(this.office()));
  protected readonly user = this.auth.user;
  protected readonly hideNav = signal(false);

  protected readonly tabs = computed(() =>
    this.office()
      ? [
          { label: 'Home', url: '/dashboard', icon: 'grid-outline' },
          { label: 'Jobs', url: '/jobs', icon: 'construct-outline' },
          { label: 'Bills', url: '/bills', icon: 'receipt-outline' },
          { label: 'More', url: '/more', icon: 'ellipsis-horizontal' },
        ]
      : [
          { label: 'Jobs', url: '/jobs', icon: 'construct-outline' },
          { label: 'Schedule', url: '/schedule', icon: 'calendar-outline' },
          { label: 'Sites', url: '/sites', icon: 'map-outline' },
          { label: 'More', url: '/more', icon: 'ellipsis-horizontal' },
        ],
  );

  constructor() {
    addIcons({
      gridOutline,
      receiptOutline,
      waterOutline,
      busOutline,
      walletOutline,
      peopleOutline,
      cubeOutline,
      cartOutline,
      idCardOutline,
      barChartOutline,
      settingsOutline,
      ellipsisHorizontal,
      addOutline,
      logOutOutline,
      moonOutline,
      sunnyOutline,
      constructOutline,
      calendarOutline,
      mapOutline,
      layersOutline,
      shieldCheckmarkOutline,
      documentTextOutline,
    });

    const sub = this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.hideNav.set(this.deepestData(this.router.routerState.snapshot.root)['hideNav'] === true);
    });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  protected toggleTheme(): void {
    this.theme.set(this.isDark() ? 'light' : 'dark');
  }

  protected async logout(): Promise<void> {
    await this.menu.close();
    await signOut(this.auth, this.sync, this.ui, this.router);
  }

  private deepestData(route: ActivatedRouteSnapshot): Record<string, unknown> {
    let r = route;
    while (r.firstChild) r = r.firstChild;
    return r.data;
  }
}
