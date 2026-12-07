import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./reports-hub.page').then((m) => m.ReportsHubPage) },
  { path: ':report', loadComponent: () => import('./report.page').then((m) => m.ReportPage) },
] satisfies Routes;
