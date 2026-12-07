import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./bill-list.page').then((m) => m.BillListPage) },
  { path: 'new', data: { hideNav: true }, loadComponent: () => import('./bill-form.page').then((m) => m.BillFormPage) },
  { path: ':id', loadComponent: () => import('./bill-detail.page').then((m) => m.BillDetailPage) },
  {
    path: ':id/edit',
    data: { hideNav: true },
    loadComponent: () => import('./bill-form.page').then((m) => m.BillFormPage),
  },
] satisfies Routes;
