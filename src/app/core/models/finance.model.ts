import type { BaseEntity, ID, ISODate } from './base.model';

/* ---------- Accounts & transactions ---------- */

export type AccountKind = 'cash' | 'bank' | 'upi';

export interface Account extends BaseEntity {
  name: string;
  kind: AccountKind;
  openingBalance: number;
}

export type TxnKind = 'in' | 'out' | 'transfer';

/** What created a transaction, so it can be traced back and kept in step. */
export type TxnRef = 'bill' | 'fuel' | 'order' | 'salary' | 'advance' | 'invoice';

export interface Transaction extends BaseEntity {
  date: ISODate;
  kind: TxnKind;
  amount: number;
  accountId: ID;
  /** Transfers only. */
  toAccountId?: ID;
  category: string;
  partyId?: ID;
  vehicleId?: ID;
  employeeId?: ID;
  refType?: TxnRef;
  refId?: ID;
  note?: string;
}

/* ---------- Inventory ---------- */

export type ItemCategory = 'bit' | 'hammer' | 'rod' | 'casing' | 'spare' | 'oil' | 'other';

export interface Item extends BaseEntity {
  name: string;
  category: ItemCategory;
  unit: string;
  /** Last purchase cost per unit, used to value stock. */
  cost: number;
  /** Selling price per unit, used for sales orders. */
  price: number;
  minStock: number;
}

export interface Warehouse extends BaseEntity {
  name: string;
  /** A rig carries its own stock; link it here. */
  vehicleId?: ID;
}

export type StockTxnKind = 'in' | 'out' | 'transfer' | 'adjust';

export interface StockTxn extends BaseEntity {
  date: ISODate;
  kind: StockTxnKind;
  itemId: ID;
  warehouseId: ID;
  /** Transfers only. */
  toWarehouseId?: ID;
  /** Always positive, except `adjust`, which may be negative. */
  qty: number;
  rate?: number;
  refType?: 'bill' | 'order';
  refId?: ID;
  note?: string;
}

/* ---------- Orders ---------- */

export type OrderKind = 'purchase' | 'sales';
export type OrderStatus = 'draft' | 'confirmed' | 'completed' | 'cancelled';

export interface OrderLine {
  itemId: ID;
  qty: number;
  rate: number;
}

export interface Order extends BaseEntity {
  orderNo: string;
  kind: OrderKind;
  date: ISODate;
  partyId: ID;
  warehouseId: ID;
  lines: OrderLine[];
  status: OrderStatus;
  /** Day the goods were received (purchase) or delivered (sales). */
  completedOn?: ISODate;
  total: number;
  notes?: string;
}
