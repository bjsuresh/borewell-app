import type { Routes } from '@angular/router';

import { officeGuard } from '../../core/guards/auth.guard';

export default [
  { path: '', loadComponent: () => import('./job-list.page').then((m) => m.JobListPage) },
  {
    path: 'new',
    canActivate: [officeGuard],
    data: { hideNav: true },
    loadComponent: () => import('./job-form.page').then((m) => m.JobFormPage),
  },
  { path: ':id', loadComponent: () => import('./job-detail.page').then((m) => m.JobDetailPage) },
  {
    path: ':id/edit',
    canActivate: [officeGuard],
    data: { hideNav: true },
    loadComponent: () => import('./job-form.page').then((m) => m.JobFormPage),
  },
] satisfies Routes;
