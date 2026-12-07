import type { Routes } from '@angular/router';

export default [
  { path: '', loadComponent: () => import('./inventory.page').then((m) => m.InventoryPage) },
  {
    path: 'move',
    data: { hideNav: true },
    loadComponent: () => import('./stock-move.page').then((m) => m.StockMovePage),
  },
  {
    path: 'items/new',
    data: { hideNav: true },
    loadComponent: () => import('./item-form.page').then((m) => m.ItemFormPage),
  },
  { path: 'items/:id', loadComponent: () => import('./item-detail.page').then((m) => m.ItemDetailPage) },
  {
    path: 'items/:id/edit',
    data: { hideNav: true },
    loadComponent: () => import('./item-form.page').then((m) => m.ItemFormPage),
  },
] satisfies Routes;
