import type { Routes } from '@angular/router';

/** `kind` reaches the shared form and detail pages as an input (withComponentInputBinding). */
const form = () => import('./tax-doc-form.page').then((m) => m.TaxDocFormPage);
const detail = () => import('./tax-doc-detail.page').then((m) => m.TaxDocDetailPage);

export default [
  { path: '', loadComponent: () => import('./billing.page').then((m) => m.BillingPage) },
  { path: 'invoices/new', data: { kind: 'invoice', hideNav: true }, loadComponent: form },
  { path: 'invoices/:id', data: { kind: 'invoice' }, loadComponent: detail },
  { path: 'invoices/:id/edit', data: { kind: 'invoice', hideNav: true }, loadComponent: form },
  { path: 'quotes/new', data: { kind: 'quote', hideNav: true }, loadComponent: form },
  { path: 'quotes/:id', data: { kind: 'quote' }, loadComponent: detail },
  { path: 'quotes/:id/edit', data: { kind: 'quote', hideNav: true }, loadComponent: form },
] satisfies Routes;
