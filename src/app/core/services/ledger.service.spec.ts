import { TestBed } from '@angular/core/testing';

import { DbService } from '../data/db.service';
import { MemoryStorageAdapter } from '../data/memory-storage.adapter';
import { defaultSettings } from '../data/seed';
import { STORAGE_ADAPTER } from '../data/storage.adapter';

import { BillService, type BillDraft } from './bill.service';
import { FuelService } from './fuel.service';
import { LedgerService } from './ledger.service';
import { StockService } from './stock.service';

/** An empty database (schema present, so no demo data is loaded). */
function setup() {
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE_ADAPTER, useValue: new MemoryStorageAdapter({ schema: 1, settings: defaultSettings() }) },
    ],
  });
  const db = TestBed.inject(DbService);
  const cash = db.accounts.add({ name: 'Cash', kind: 'cash', openingBalance: 1000 });
  const bank = db.accounts.add({ name: 'Bank', kind: 'bank', openingBalance: 0 });
  const rig = db.vehicles.add({ name: 'Rig 1', regNo: 'AP 1', kind: 'rig', status: 'active' });
  const customer = db.parties.add({ name: 'Customer', kind: 'customer', openingBalance: 0 });
  const agent = db.parties.add({ name: 'Agent', kind: 'agent', openingBalance: 0 });
  const bunk = db.parties.add({ name: 'Bunk', kind: 'vendor', openingBalance: 0 });
  return {
    db,
    ledger: TestBed.inject(LedgerService),
    bills: TestBed.inject(BillService),
    fuel: TestBed.inject(FuelService),
    stock: TestBed.inject(StockService),
    cash,
    bank,
    rig,
    customer,
    agent,
    bunk,
  };
}

function draft(over: Partial<BillDraft>): BillDraft {
  return {
    date: '2026-12-01',
    vehicleId: '',
    customerId: '',
    billTo: 'customer',
    place: 'Village',
    boreType: 'new',
    diameter: 6.5,
    depthFt: 300,
    slabs: [{ from: 0, to: 1000, rate: 100 }],
    casing: [],
    extras: [],
    agentFuelLitres: 0,
    agentFuelRate: 95,
    discount: 0,
    agentCommission: 0,
    stockUsed: [],
    ...over,
  };
}

describe('LedgerService', () => {
  it('moves money between accounts', () => {
    const { ledger, cash, bank } = setup();
    ledger.addTxn({ date: '2026-12-01', kind: 'in', amount: 500, accountId: cash.id, category: 'Other income' });
    ledger.addTxn({
      date: '2026-12-01',
      kind: 'transfer',
      amount: 300,
      accountId: cash.id,
      toAccountId: bank.id,
      category: 'Transfer',
    });
    expect(ledger.accountBalances().get(cash.id)).toBe(1200);
    expect(ledger.accountBalances().get(bank.id)).toBe(300);
    expect(ledger.cashInHand()).toBe(1500);
  });

  it('bills the payer and settles with receipts', () => {
    const { ledger, bills, rig, customer, cash } = setup();
    const bill = bills.save(draft({ vehicleId: rig.id, customerId: customer.id }));
    expect(bill.total).toBe(30000);
    expect(ledger.balanceOf(customer)).toBe(30000);

    bills.receivePayment(bill, 10000, cash.id, '2026-12-02');
    expect(ledger.balanceOf(customer)).toBe(20000);
    expect(bills.status(bill)).toBe('partial');
    expect(ledger.totalReceivable()).toBe(20000);
  });

  it('bills the agent when the agent pays, net of the diesel they gave', () => {
    const { ledger, bills, db, rig, customer, agent } = setup();
    const bill = bills.save(
      draft({ vehicleId: rig.id, customerId: customer.id, agentId: agent.id, billTo: 'agent', agentFuelLitres: 100 }),
    );
    expect(bill.total).toBe(30000 - 9500);
    expect(ledger.balanceOf(agent)).toBe(20500);
    expect(ledger.balanceOf(customer)).toBe(0);
    // The agent's diesel is logged against the rig, linked to the bill, and not double-counted.
    const fuel = db.fuel.all().filter((f) => f.billId === bill.id);
    expect(fuel).toHaveLength(1);
    expect(fuel[0]).toMatchObject({ source: 'agent', litres: 100, amount: 9500 });
  });

  it('owes the agent commission on customer-paid bills', () => {
    const { ledger, bills, rig, customer, agent } = setup();
    bills.save(
      draft({
        vehicleId: rig.id,
        customerId: customer.id,
        agentId: agent.id,
        billTo: 'customer',
        agentCommission: 1500,
      }),
    );
    expect(ledger.balanceOf(agent)).toBe(-1500);
  });

  it('treats diesel on credit as payable and paid diesel as an expense', () => {
    const { ledger, fuel, db, rig, bunk, cash } = setup();
    fuel.save({
      date: '2026-12-01',
      vehicleId: rig.id,
      source: 'company',
      litres: 100,
      rate: 95,
      amount: 9500,
      vendorId: bunk.id,
    });
    expect(ledger.balanceOf(bunk)).toBe(-9500);

    const paid = fuel.save({
      date: '2026-12-01',
      vehicleId: rig.id,
      source: 'company',
      litres: 10,
      rate: 95,
      amount: 950,
      vendorId: bunk.id,
      paidFromAccountId: cash.id,
    });
    expect(ledger.balanceOf(bunk)).toBe(-9500);
    expect(ledger.accountBalances().get(cash.id)).toBe(1000 - 950);

    fuel.remove(paid.id);
    expect(db.transactions.all()).toHaveLength(0);
    expect(ledger.accountBalances().get(cash.id)).toBe(1000);
  });

  it('removes everything hanging off a deleted bill', () => {
    const { bills, db, stock, rig, customer, agent, cash } = setup();
    const store = db.warehouses.add({ name: 'On rig', vehicleId: rig.id });
    const item = db.items.add({ name: 'Bit', category: 'bit', unit: 'pcs', cost: 1, price: 1, minStock: 0 });
    stock.post({ date: '2026-12-01', kind: 'in', itemId: item.id, warehouseId: store.id, qty: 5 });

    const bill = bills.save(
      draft({
        vehicleId: rig.id,
        customerId: customer.id,
        agentId: agent.id,
        billTo: 'agent',
        agentFuelLitres: 50,
        stockUsed: [{ itemId: item.id, qty: 2 }],
      }),
    );
    bills.receivePayment(bill, 1000, cash.id, '2026-12-01');
    expect(stock.qty(item.id, store.id)).toBe(3);

    bills.remove(bill.id);
    expect(db.bills.all()).toHaveLength(0);
    expect(db.fuel.all()).toHaveLength(0);
    expect(db.transactions.all()).toHaveLength(0);
    expect(stock.qty(item.id, store.id)).toBe(5);
  });
});

describe('BillService lump-sum receipts', () => {
  it('settles a payer’s bills oldest-first from receipts not tied to a bill', () => {
    const { bills, ledger, rig, customer, cash } = setup();
    const older = bills.save(draft({ vehicleId: rig.id, customerId: customer.id, date: '2026-11-01' })); // 30,000
    const newer = bills.save(draft({ vehicleId: rig.id, customerId: customer.id, date: '2026-11-10' })); // 30,000
    ledger.addTxn({
      date: '2026-12-01',
      kind: 'in',
      amount: 40000,
      accountId: cash.id,
      category: 'Bill receipt',
      partyId: customer.id,
    });

    expect(bills.status(older)).toBe('paid');
    expect(bills.received(newer)).toBe(10000);
    expect(bills.appliedFromLumpSum(newer)).toBe(10000);
    expect(ledger.balanceOf(customer)).toBe(20000);
  });
});
