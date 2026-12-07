import type { Order, OrderKind, OrderStatus } from '../../core/models';

/** Tag tone per status (theme/ui.scss `.tag--*`); empty = neutral. */
export const ORDER_STATUS_TONE: Record<OrderStatus, string> = {
  draft: '',
  confirmed: 'primary',
  completed: 'success',
  cancelled: 'danger',
};

export const ORDER_KIND: Record<OrderKind, string> = {
  purchase: 'Purchase',
  sales: 'Sales',
};

/** "Received" for purchases, "Delivered" for sales. */
export const completeVerb = (kind: OrderKind): string => (kind === 'purchase' ? 'received' : 'delivered');

export const statusText = (o: Order, label: Record<OrderStatus, string>): string =>
  o.status === 'completed' ? (o.kind === 'purchase' ? 'Received' : 'Delivered') : label[o.status];

/** Query params for the payment form in Accounts. */
export function paymentParams(o: Order): Record<string, string | number> {
  return o.kind === 'purchase'
    ? { kind: 'out', partyId: o.partyId, category: 'Vendor payment', amount: o.total, note: o.orderNo }
    : { kind: 'in', partyId: o.partyId, category: 'Sales receipt', amount: o.total, note: o.orderNo };
}
