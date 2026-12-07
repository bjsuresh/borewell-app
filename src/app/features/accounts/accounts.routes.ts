import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./accounts.page').then((m) => m.AccountsPage) },
  { path: 'new', data: { hideNav: true }, loadComponent: () => import('./txn-form.page').then((m) => m.TxnFormPage) },
  {
    path: ':id/edit',
    data: { hideNav: true },
    loadComponent: () => import('./txn-form.page').then((m) => m.TxnFormPage),
  },
] satisfies Routes;
