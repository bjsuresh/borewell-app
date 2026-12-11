import type { Routes } from '@angular/router';

import { cloudOwnerGuard } from '../../core/guards/auth.guard';

export default [
  { path: '', loadComponent: () => import('./settings.page').then((m) => m.SettingsPage) },
  {
    path: 'staff',
    canActivate: [cloudOwnerGuard],
    loadComponent: () => import('./staff-logins.page').then((m) => m.StaffLoginsPage),
  },
] satisfies Routes;
