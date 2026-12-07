import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./vehicle-list.page').then((m) => m.VehicleListPage) },
  {
    path: 'new',
    data: { hideNav: true },
    loadComponent: () => import('./vehicle-form.page').then((m) => m.VehicleFormPage),
  },
  { path: ':id', loadComponent: () => import('./vehicle-detail.page').then((m) => m.VehicleDetailPage) },
  {
    path: ':id/edit',
    data: { hideNav: true },
    loadComponent: () => import('./vehicle-form.page').then((m) => m.VehicleFormPage),
  },
] satisfies Routes;
