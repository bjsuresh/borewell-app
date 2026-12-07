import { addIcons } from 'ionicons';
import {
  add,
  alertCircleOutline,
  arrowDownCircleOutline,
  arrowUpCircleOutline,
  buildOutline,
  constructOutline,
  createOutline,
  cubeOutline,
  discOutline,
  ellipseOutline,
  flaskOutline,
  gitCommitOutline,
  hammerOutline,
  layersOutline,
  optionsOutline,
  storefrontOutline,
  swapHorizontalOutline,
  trashOutline,
  walletOutline,
} from 'ionicons/icons';

import type { ItemCategory, StockTxn, StockTxnKind } from '../../core/models';

/** Icons shared by the inventory pages; registered once per page constructor. */
export function registerInventoryIcons(): void {
  addIcons({
    add,
    alertCircleOutline,
    arrowDownCircleOutline,
    arrowUpCircleOutline,
    buildOutline,
    constructOutline,
    createOutline,
    cubeOutline,
    discOutline,
    ellipseOutline,
    flaskOutline,
    gitCommitOutline,
    hammerOutline,
    layersOutline,
    optionsOutline,
    storefrontOutline,
    swapHorizontalOutline,
    trashOutline,
    walletOutline,
  });
}

export const CATEGORY_ICON: Record<ItemCategory, string> = {
  bit: 'disc-outline',
  hammer: 'hammer-outline',
  rod: 'git-commit-outline',
  casing: 'ellipse-outline',
  spare: 'build-outline',
  oil: 'flask-outline',
  other: 'cube-outline',
};

export const MOVE_ICON: Record<StockTxnKind, string> = {
  in: 'arrow-down-circle-outline',
  out: 'arrow-up-circle-outline',
  transfer: 'swap-horizontal-outline',
  adjust: 'options-outline',
};

/** Avatar tone class per movement kind (theme/ui.scss `.avatar.*`). */
export const MOVE_TONE: Record<StockTxnKind, string> = {
  in: 'success',
  out: 'danger',
  transfer: '',
  adjust: 'neutral',
};

export const CATEGORY_ORDER: ItemCategory[] = ['bit', 'hammer', 'rod', 'casing', 'spare', 'oil', 'other'];

/** Where a movement came from, for a link back to the bill or order. */
export function refLink(t: StockTxn): string[] | null {
  if (t.refType === 'bill' && t.refId) return ['/bills', t.refId];
  if (t.refType === 'order' && t.refId) return ['/orders', t.refId];
  return null;
}

/** Signed quantity as it affects stock on hand (transfers move, so they show unsigned). */
export function signedQty(t: StockTxn): string {
  if (t.kind === 'in') return `+${t.qty}`;
  if (t.kind === 'out') return `−${t.qty}`;
  if (t.kind === 'adjust') return t.qty >= 0 ? `+${t.qty}` : `−${Math.abs(t.qty)}`;
  return `${t.qty}`;
}
