import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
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
import { DbService } from '../core/data/db.service';
import { AuthService } from '../core/services/auth.service';
import { ThemeService } from '../core/services/theme.service';

import { BrandMarkComponent } from './brand-mark.component';
import { NAV_GROUPS } from './nav';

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
  protected readonly db = inject(DbService);

  protected readonly appName = environment.appName;
  protected readonly groups = NAV_GROUPS;
  protected readonly user = this.auth.user;
  protected readonly hideNav = signal(false);

  protected readonly tabs = [
    { label: 'Home', url: '/dashboard', icon: 'grid-outline' },
    { label: 'Jobs', url: '/jobs', icon: 'construct-outline' },
    { label: 'Bills', url: '/bills', icon: 'receipt-outline' },
    { label: 'More', url: '/more', icon: 'ellipsis-horizontal' },
  ];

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
    this.auth.logout();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  private deepestData(route: ActivatedRouteSnapshot): Record<string, unknown> {
    let r = route;
    while (r.firstChild) r = r.firstChild;
    return r.data;
  }
}
