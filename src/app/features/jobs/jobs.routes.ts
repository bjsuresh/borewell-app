import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./job-list.page').then((m) => m.JobListPage) },
  { path: 'new', data: { hideNav: true }, loadComponent: () => import('./job-form.page').then((m) => m.JobFormPage) },
  { path: ':id', loadComponent: () => import('./job-detail.page').then((m) => m.JobDetailPage) },
  {
    path: ':id/edit',
    data: { hideNav: true },
    loadComponent: () => import('./job-form.page').then((m) => m.JobFormPage),
  },
] satisfies Routes;
