import type { Routes } from '@angular/router';

import { authGuard, officeGuard } from './core/guards/auth.guard';
import { ShellComponent } from './layout/shell.component';

/**
 * Top-level map. Each feature owns its child routes in `features/<name>/<name>.routes.ts`
 * and is lazy-loaded. Routes with `data: { hideNav: true }` (forms) hide the mobile
 * bottom bar so the keyboard and the save button get the space.
 */
export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage) },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        canActivate: [officeGuard],
        loadComponent: () => import('./features/dashboard/dashboard.page').then((m) => m.DashboardPage),
      },
      { path: 'jobs', loadChildren: () => import('./features/jobs/jobs.routes') },
      {
        path: 'drilling',
        loadComponent: () => import('./features/jobs/drilling-records.page').then((m) => m.DrillingRecordsPage),
      },
      {
        path: 'schedule',
        loadComponent: () => import('./features/schedule/schedule.page').then((m) => m.SchedulePage),
      },
      { path: 'sites', loadComponent: () => import('./features/sites/site-map.page').then((m) => m.SiteMapPage) },
      { path: 'amc', canActivate: [officeGuard], loadChildren: () => import('./features/amc/amc.routes') },
      { path: 'billing', canActivate: [officeGuard], loadChildren: () => import('./features/billing/billing.routes') },
      { path: 'bills', canActivate: [officeGuard], loadChildren: () => import('./features/bills/bills.routes') },
      { path: 'fuel', canActivate: [officeGuard], loadChildren: () => import('./features/fuel/fuel.routes') },
      {
        path: 'accounts',
        canActivate: [officeGuard],
        loadChildren: () => import('./features/accounts/accounts.routes'),
      },
      { path: 'people', canActivate: [officeGuard], loadChildren: () => import('./features/people/people.routes') },
      {
        path: 'vehicles',
        canActivate: [officeGuard],
        loadChildren: () => import('./features/vehicles/vehicles.routes'),
      },
      {
        path: 'inventory',
        canActivate: [officeGuard],
        loadChildren: () => import('./features/inventory/inventory.routes'),
      },
      { path: 'orders', canActivate: [officeGuard], loadChildren: () => import('./features/orders/orders.routes') },
      { path: 'payroll', canActivate: [officeGuard], loadChildren: () => import('./features/payroll/payroll.routes') },
      { path: 'reports', canActivate: [officeGuard], loadChildren: () => import('./features/reports/reports.routes') },
      { path: 'settings', loadChildren: () => import('./features/settings/settings.routes') },
      { path: 'more', loadComponent: () => import('./features/more/more.page').then((m) => m.MorePage) },
    ],
  },
  { path: '**', redirectTo: '' },
];
