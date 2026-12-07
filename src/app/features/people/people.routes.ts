import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./people-list.page').then((m) => m.PeopleListPage) },
  {
    path: 'new',
    data: { hideNav: true },
    loadComponent: () => import('./person-form.page').then((m) => m.PersonFormPage),
  },
  { path: ':id', loadComponent: () => import('./person-detail.page').then((m) => m.PersonDetailPage) },
  {
    path: ':id/edit',
    data: { hideNav: true },
    loadComponent: () => import('./person-form.page').then((m) => m.PersonFormPage),
  },
] satisfies Routes;
