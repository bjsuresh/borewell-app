import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./fuel-list.page').then((m) => m.FuelListPage) },
  { path: 'new', data: { hideNav: true }, loadComponent: () => import('./fuel-form.page').then((m) => m.FuelFormPage) },
  {
    path: ':id/edit',
    data: { hideNav: true },
    loadComponent: () => import('./fuel-form.page').then((m) => m.FuelFormPage),
  },
] satisfies Routes;
