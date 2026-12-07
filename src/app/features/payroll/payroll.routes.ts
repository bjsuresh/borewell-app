import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./payroll.page').then((m) => m.PayrollPage) },
  {
    path: 'staff/new',
    data: { hideNav: true },
    loadComponent: () => import('./employee-form.page').then((m) => m.EmployeeFormPage),
  },
  {
    path: 'staff/:id/edit',
    data: { hideNav: true },
    loadComponent: () => import('./employee-form.page').then((m) => m.EmployeeFormPage),
  },
] satisfies Routes;
