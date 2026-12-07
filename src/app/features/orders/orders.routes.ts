import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./order-list.page').then((m) => m.OrderListPage) },
  {
    path: 'new',
    data: { hideNav: true },
    loadComponent: () => import('./order-form.page').then((m) => m.OrderFormPage),
  },
  { path: ':id', loadComponent: () => import('./order-detail.page').then((m) => m.OrderDetailPage) },
  {
    path: ':id/edit',
    data: { hideNav: true },
    loadComponent: () => import('./order-form.page').then((m) => m.OrderFormPage),
  },
] satisfies Routes;
