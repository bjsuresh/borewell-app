import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./amc-list.page').then((m) => m.AmcListPage) },
  { path: 'new', data: { hideNav: true }, loadComponent: () => import('./amc-form.page').then((m) => m.AmcFormPage) },
  { path: ':id', loadComponent: () => import('./amc-detail.page').then((m) => m.AmcDetailPage) },
  {
    path: ':id/edit',
    data: { hideNav: true },
    loadComponent: () => import('./amc-form.page').then((m) => m.AmcFormPage),
  },
] satisfies Routes;
