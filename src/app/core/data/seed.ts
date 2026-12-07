import {
  type Account,
  type AmcContract,
  type AmcFrequency,
  type AppSettings,
  type AttendanceDay,
  type AttendanceMark,
  type BaseEntity,
  type Bill,
  type BoreType,
  type DocKind,
  type DrillingLayer,
  type Employee,
  type FuelEntry,
  type Invoice,
  type Item,
  type Job,
  type JobEvent,
  JOB_STAGES,
  type JobStage,
  type Order,
  type Party,
  type Quotation,
  type ServiceType,
  type StockTxn,
  type TaxLine,
  type Transaction,
  type Vehicle,
  type Warehouse,
} from '../models';
import {
  addDays,
  addMonths,
  computeBill,
  computeTax,
  daysBetween,
  daysInMonth,
  firstVisit,
  fyShort,
  monthRange,
  newId,
  parseISODate,
  today,
} from '../utils';

export function defaultSettings(): AppSettings {
  return {
    company: {
      name: 'Sri Sai Borewells',
      owner: 'K. Ravi Kumar',
      phone: '98490 12345',
      address: 'Main Road, Madanapalle, Andhra Pradesh',
      gstin: '',
      state: '',
      upiId: '',
      bankName: '',
      bankAccount: '',
      ifsc: '',
    },
    billPrefix: 'BT',
    nextBillNo: 1,
    nextOrderNo: 1,
    stepRates: [
      { from: 0, to: 300, rate: 90 },
      { from: 300, to: 400, rate: 100 },
      { from: 400, to: 500, rate: 110 },
      { from: 500, to: 600, rate: 130 },
      { from: 600, to: 700, rate: 150 },
      { from: 700, to: 800, rate: 180 },
      { from: 800, to: 900, rate: 210 },
      { from: 900, to: 1000, rate: 250 },
      { from: 1000, to: 1100, rate: 290 },
      { from: 1100, to: 1200, rate: 340 },
    ],
    casingPresets: [
      { label: '7" PVC casing', qty: 0, rate: 380 },
      { label: '10" PVC casing', qty: 0, rate: 900 },
      { label: '7" MS casing', qty: 0, rate: 650 },
    ],
    extraPresets: ['Transport', 'Crew bata', 'Flushing', 'Welding', 'Collar & cap'],
    defaultDieselRate: 94.5,
    incomeCategories: ['Bill receipt', 'Invoice receipt', 'Sales receipt', 'Other income'],
    expenseCategories: [
      'Diesel',
      'Food & bata',
      'Repairs',
      'Spares',
      'Salary',
      'Salary advance',
      'Commission',
      'Vendor payment',
      'Toll & permit',
      'Rent',
      'Vehicle EMI',
      'Office',
      'Other',
    ],
    theme: 'system',
    docPrefixes: { job: 'JOB', quote: 'QT', invoice: 'INV', amc: 'AMC' },
    docCounters: {},
    defaultGstRate: 18,
    invoiceDueDays: 15,
    invoiceTerms: 'Goods once supplied will not be taken back. Payment due by the date shown.',
  };
}

/**
 * Saved settings completed with defaults for fields added after they were saved,
 * so older backups and installs keep working.
 */
export function withDefaults(saved: Partial<AppSettings> | null | undefined): AppSettings {
  const d = defaultSettings();
  if (!saved) return d;
  return {
    ...d,
    ...saved,
    company: { ...d.company, ...saved.company },
    docPrefixes: { ...d.docPrefixes, ...saved.docPrefixes },
    docCounters: { ...saved.docCounters },
  };
}

/* ------------------------------------------------------------------ */

/** Deterministic PRNG so the demo looks the same on every reset. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A believable three-month history for a two-rig business around Madanapalle:
 * bills with step rates, agent diesel, receipts, company diesel, expenses, stock, payroll.
 */
export function buildSeed(): Record<string, unknown> {
  const rand = rng(42);
  const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
  const between = (min: number, max: number, step = 1) => min + Math.floor((rand() * (max - min)) / step) * step;
  const stamp = new Date().toISOString();
  const mk = <T extends BaseEntity>(data: Omit<T, keyof BaseEntity>): T =>
    ({ ...data, id: newId(), createdAt: stamp, updatedAt: stamp }) as T;

  const settings = defaultSettings();
  const t0 = today();

  /* Accounts */
  const cash = mk<Account>({ name: 'Cash', kind: 'cash', openingBalance: 25000 });
  const bank = mk<Account>({ name: 'SBI Current A/c', kind: 'bank', openingBalance: 150000 });
  const upi = mk<Account>({ name: 'UPI', kind: 'upi', openingBalance: 0 });
  const accounts = [cash, bank, upi];

  /* Vehicles */
  const rig1 = mk<Vehicle>({
    name: 'Rig 1',
    regNo: 'AP 39 TB 4521',
    kind: 'rig',
    make: 'PRD 300 on Tata 2518',
    status: 'active',
  });
  const rig2 = mk<Vehicle>({
    name: 'Rig 2',
    regNo: 'AP 39 TC 7788',
    kind: 'rig',
    make: 'KLR 250 on Ashok Leyland',
    status: 'active',
  });
  const comp = mk<Vehicle>({
    name: 'Compressor 1',
    regNo: 'AP 39 TD 1102',
    kind: 'compressor',
    make: 'ELGi 1100 CFM',
    status: 'active',
  });
  const lorry = mk<Vehicle>({
    name: 'Support lorry',
    regNo: 'AP 39 TA 9090',
    kind: 'support',
    make: 'Eicher Pro',
    status: 'idle',
  });
  const vehicles = [rig1, rig2, comp, lorry];
  const rigs = [rig1, rig2];

  /* People */
  const party = (name: string, kind: Party['kind'], place: string, phone: string, openingBalance = 0) =>
    mk<Party>({ name, kind, place, phone, openingBalance });
  const agents = [
    party('Ramesh Reddy', 'agent', 'Madanapalle', '94401 22331'),
    party('Srinivas Naidu', 'agent', 'Punganur', '99632 44120'),
    party('Venkatesh G', 'agent', 'Palamaner', '90004 77215', 12000),
    party('Prakash Rao', 'agent', 'Kuppam', '96526 31890'),
  ];
  const customers = [
    party('Narasimha Murthy', 'customer', 'Vayalpad', '98480 11223'),
    party('Lakshmamma', 'customer', 'Kalikiri', '97011 55678'),
    party('Chandra Sekhar', 'customer', 'B. Kothakota', '94943 22110'),
    party('Gopal Krishna', 'customer', 'Thamballapalle', '88971 30411'),
    party('Anjaneyulu', 'customer', 'Mulakalacheruvu', '93910 87766'),
    party('Sarojamma', 'customer', 'Nimmanapalle', '96180 44532'),
    party('Raghunath Reddy', 'customer', 'Peddamandyam', '99491 20087'),
    party('Subramanyam', 'customer', 'Gurramkonda', '94418 66009'),
    party('Parvathi Devi', 'customer', 'Ramasamudram', '91770 23345'),
    party('Mohan Babu', 'customer', 'Chowdepalle', '98665 10221'),
  ];
  const bunk = party('Sri Balaji Fuels', 'vendor', 'Madanapalle', '08571 223344', -18000);
  const pipes = party('Lakshmi Pipes & Casings', 'vendor', 'Tirupati', '0877 2255667');
  const tools = party('Hindustan Drill Tools', 'vendor', 'Bengaluru', '080 41126789');
  const partner = party('S. Mahesh (partner)', 'partner', 'Madanapalle', '98490 55667');
  const riceMill = party('Sri Venkateswara Rice Mill', 'customer', 'Madanapalle', '94402 61188');
  const farms = party('Green Acres Farms', 'customer', 'Punganur', '90300 41276');
  const apartments = party('Lakshmi Residency Apartments', 'customer', 'Madanapalle', '99087 22015');
  const firms = [riceMill, farms, apartments];
  const parties = [...agents, ...customers, ...firms, bunk, pipes, tools, partner];

  /* Team */
  const emp = (
    name: string,
    role: Employee['role'],
    vehicleId: string | undefined,
    payType: Employee['payType'],
    rate: number,
  ) => mk<Employee>({ name, role, vehicleId, payType, rate, phone: '', joinDate: addDays(t0, -400), active: true });
  const employees = [
    emp('Basha', 'driller', rig1.id, 'monthly', 28000),
    emp('Raju', 'operator', rig1.id, 'monthly', 22000),
    emp('Siva', 'helper', rig1.id, 'daily', 700),
    emp('Kumar', 'driver', rig1.id, 'monthly', 18000),
    emp('Mallesh', 'driller', rig2.id, 'monthly', 27000),
    emp('Naveen', 'operator', rig2.id, 'monthly', 21000),
    emp('Hari', 'helper', rig2.id, 'daily', 700),
    emp('Yusuf', 'supervisor', undefined, 'monthly', 32000),
  ];
  const tech = (name: string, skills: string, rate: number, phone: string) =>
    mk<Employee>({
      name,
      role: 'technician',
      skills,
      payType: 'daily',
      rate,
      phone,
      joinDate: addDays(t0, -300),
      active: true,
    });
  const prasad = tech('Prasad', 'Pump installation, Electrician', 900, '98480 77102');
  const ismail = tech('Ismail', 'Motor rewinding, Pump repair', 850, '97040 31867');
  employees.push(prasad, ismail);

  /* Inventory */
  const item = (
    name: string,
    category: Item['category'],
    unit: string,
    cost: number,
    price: number,
    minStock: number,
  ) => mk<Item>({ name, category, unit, cost, price, minStock });
  const bit65 = item('Button bit 6.5"', 'bit', 'pcs', 18000, 22000, 2);
  const bit8 = item('Button bit 8"', 'bit', 'pcs', 26000, 31000, 1);
  const hammer = item('DTH hammer 6"', 'hammer', 'pcs', 85000, 98000, 1);
  const rod = item('Drill rod 20 ft', 'rod', 'pcs', 14000, 16500, 4);
  const pvc7 = item('PVC casing 7"', 'casing', 'ft', 330, 380, 300);
  const pvc10 = item('PVC casing 10"', 'casing', 'ft', 780, 900, 60);
  const compOil = item('Compressor oil', 'oil', 'ltr', 260, 300, 20);
  const hydOil = item('Hydraulic oil', 'oil', 'ltr', 180, 210, 20);
  const grease = item('Grease', 'spare', 'kg', 220, 260, 5);
  const items = [bit65, bit8, hammer, rod, pvc7, pvc10, compOil, hydOil, grease];

  const godown = mk<Warehouse>({ name: 'Main godown' });
  const wRig1 = mk<Warehouse>({ name: 'On Rig 1', vehicleId: rig1.id });
  const wRig2 = mk<Warehouse>({ name: 'On Rig 2', vehicleId: rig2.id });
  const warehouses = [godown, wRig1, wRig2];
  const rigStore = new Map([
    [rig1.id, wRig1.id],
    [rig2.id, wRig2.id],
  ]);

  const opening = addDays(t0, -100);
  const stock = (data: Omit<StockTxn, keyof BaseEntity>) => mk<StockTxn>(data);
  const stockTxns: StockTxn[] = [
    stock({
      date: opening,
      kind: 'in',
      itemId: bit65.id,
      warehouseId: godown.id,
      qty: 4,
      rate: bit65.cost,
      note: 'Opening stock',
    }),
    stock({
      date: opening,
      kind: 'in',
      itemId: bit8.id,
      warehouseId: godown.id,
      qty: 1,
      rate: bit8.cost,
      note: 'Opening stock',
    }),
    stock({
      date: opening,
      kind: 'in',
      itemId: rod.id,
      warehouseId: godown.id,
      qty: 6,
      rate: rod.cost,
      note: 'Opening stock',
    }),
    stock({
      date: opening,
      kind: 'in',
      itemId: pvc10.id,
      warehouseId: godown.id,
      qty: 120,
      rate: pvc10.cost,
      note: 'Opening stock',
    }),
    stock({
      date: opening,
      kind: 'in',
      itemId: compOil.id,
      warehouseId: godown.id,
      qty: 60,
      rate: compOil.cost,
      note: 'Opening stock',
    }),
    stock({
      date: opening,
      kind: 'in',
      itemId: hydOil.id,
      warehouseId: godown.id,
      qty: 15,
      rate: hydOil.cost,
      note: 'Opening stock',
    }),
    stock({
      date: opening,
      kind: 'in',
      itemId: grease.id,
      warehouseId: godown.id,
      qty: 12,
      rate: grease.cost,
      note: 'Opening stock',
    }),
    stock({
      date: opening,
      kind: 'in',
      itemId: hammer.id,
      warehouseId: wRig1.id,
      qty: 1,
      rate: hammer.cost,
      note: 'Opening stock',
    }),
    stock({
      date: opening,
      kind: 'in',
      itemId: hammer.id,
      warehouseId: wRig2.id,
      qty: 1,
      rate: hammer.cost,
      note: 'Opening stock',
    }),
    stock({
      date: opening,
      kind: 'in',
      itemId: bit65.id,
      warehouseId: wRig1.id,
      qty: 1,
      rate: bit65.cost,
      note: 'Opening stock',
    }),
    stock({
      date: opening,
      kind: 'in',
      itemId: bit65.id,
      warehouseId: wRig2.id,
      qty: 1,
      rate: bit65.cost,
      note: 'Opening stock',
    }),
  ];

  /* Bills, receipts and agent diesel */
  const bills: Bill[] = [];
  const fuel: FuelEntry[] = [];
  const transactions: Transaction[] = [];
  const txn = (data: Omit<Transaction, keyof BaseEntity>) => transactions.push(mk<Transaction>(data));
  const payAccounts = [cash, cash, bank, upi];
  let billNo = 1;

  for (let daysAgo = 95; daysAgo >= 0; daysAgo -= between(2, 5)) {
    for (const rig of rigs) {
      if (rand() < 0.25) continue; // rig idle that day
      const date = addDays(t0, -daysAgo);
      const customer = pick(customers);
      const agent = rand() < 0.7 ? pick(agents) : undefined;
      const billTo = agent && rand() < 0.75 ? 'agent' : 'customer';
      const boreType: BoreType = rand() < 0.85 ? 'new' : pick(['reboring', 'deepening', 'flushing'] as const);
      const depthFt = boreType === 'flushing' ? between(200, 500, 10) : between(280, 1000, 10);
      const casingFt = boreType === 'new' ? between(40, 120, 20) : 0;
      const agentFuelLitres = agent && rand() < 0.6 ? between(40, 140, 10) : 0;
      const draft = {
        depthFt,
        slabs: settings.stepRates,
        casing: casingFt ? [{ label: '7" PVC casing', qty: casingFt, rate: 380 }] : [],
        extras: rand() < 0.4 ? [{ label: 'Transport', qty: 1, rate: between(1000, 3000, 500) }] : [],
        agentFuelLitres,
        agentFuelRate: settings.defaultDieselRate,
        discount: rand() < 0.2 ? between(500, 2000, 500) : 0,
      };
      const amounts = computeBill(draft);
      const bill = mk<Bill>({
        ...draft,
        billNo: `${settings.billPrefix}-${String(billNo++).padStart(4, '0')}`,
        date,
        vehicleId: rig.id,
        customerId: customer.id,
        agentId: agent?.id,
        billTo,
        place: customer.place ?? '',
        boreType,
        diameter: 6.5,
        agentCommission: agent && billTo === 'customer' ? depthFt * 5 : 0,
        waterYield: pick(['1 inch', '1.5 inch', '2 inch', '2.5 inch', '3 inch', 'Dry']),
        stockUsed: casingFt ? [{ itemId: pvc7.id, qty: casingFt }] : [],
        drillingAmount: amounts.drillingAmount,
        total: amounts.total,
      });
      bills.push(bill);

      if (casingFt) {
        stockTxns.push(
          stock({
            date,
            kind: 'out',
            itemId: pvc7.id,
            warehouseId: rigStore.get(rig.id)!,
            qty: casingFt,
            refType: 'bill',
            refId: bill.id,
          }),
        );
      }
      if (agentFuelLitres && agent) {
        fuel.push(
          mk<FuelEntry>({
            date,
            vehicleId: rig.id,
            source: 'agent',
            litres: agentFuelLitres,
            rate: settings.defaultDieselRate,
            amount: agentFuelLitres * settings.defaultDieselRate,
            agentId: agent.id,
            billId: bill.id,
          }),
        );
      }

      // Older bills are mostly settled; recent ones carry balances.
      const payerId = billTo === 'agent' && agent ? agent.id : customer.id;
      const settled =
        daysAgo > 30 ? (rand() < 0.8 ? 1 : 0.6) : daysAgo > 7 ? pick([1, 0.5, 0.7, 0]) : pick([0.3, 0.5, 0]);
      const advance = Math.round((bill.total * Math.min(settled, 0.5)) / 100) * 100;
      const rest = Math.min(bill.total - advance, Math.round((bill.total * settled - advance) / 100) * 100);
      const receipt = (amount: number, on: string) =>
        amount > 0 &&
        txn({
          date: on,
          kind: 'in',
          amount,
          accountId: pick(payAccounts).id,
          category: 'Bill receipt',
          partyId: payerId,
          vehicleId: rig.id,
          refType: 'bill',
          refId: bill.id,
          note: bill.billNo,
        });
      receipt(advance, date);
      receipt(rest, addDays(date, Math.min(daysAgo, between(3, 15))));
    }
  }

  /* Casing: opening stock in the godown, moved to each rig ahead of what its bills used */
  const casingUse = new Map<string, number>();
  for (const b of bills)
    for (const s of b.stockUsed)
      if (s.itemId === pvc7.id) casingUse.set(b.vehicleId, (casingUse.get(b.vehicleId) ?? 0) + s.qty);
  const toRigs = [...casingUse.values()].reduce((a, b) => a + Math.ceil((b + 200) / 100) * 100, 0);
  stockTxns.push(
    stock({
      date: opening,
      kind: 'in',
      itemId: pvc7.id,
      warehouseId: godown.id,
      qty: toRigs + 900,
      rate: pvc7.cost,
      note: 'Opening stock',
    }),
  );
  for (const [vehicleId, used] of casingUse) {
    stockTxns.push(
      stock({
        date: addDays(opening, 1),
        kind: 'transfer',
        itemId: pvc7.id,
        warehouseId: godown.id,
        toWarehouseId: rigStore.get(vehicleId)!,
        qty: Math.ceil((used + 200) / 100) * 100,
      }),
    );
  }

  /* Company diesel: every few days per rig, alternately paid and on credit */
  let meter1 = 48210;
  let meter2 = 31560;
  for (let daysAgo = 94; daysAgo >= 0; daysAgo -= between(3, 6)) {
    for (const rig of rigs) {
      const litres = between(150, 320, 10);
      const rate = settings.defaultDieselRate;
      const paid = rand() < 0.5;
      const meter = rig === rig1 ? (meter1 += between(60, 140)) : (meter2 += between(60, 140));
      const entry = mk<FuelEntry>({
        date: addDays(t0, -daysAgo),
        vehicleId: rig.id,
        source: 'company',
        litres,
        rate,
        amount: litres * rate,
        vendorId: bunk.id,
        paidFromAccountId: paid ? cash.id : undefined,
        meter,
      });
      fuel.push(entry);
      if (paid) {
        txn({
          date: entry.date,
          kind: 'out',
          amount: entry.amount,
          accountId: cash.id,
          category: 'Diesel',
          vehicleId: rig.id,
          refType: 'fuel',
          refId: entry.id,
          note: `${litres} L diesel`,
        });
      }
    }
  }

  /* Running expenses and vendor settlements */
  for (let daysAgo = 91; daysAgo >= 0; daysAgo -= 7) {
    const date = addDays(t0, -daysAgo);
    for (const rig of rigs) {
      txn({
        date,
        kind: 'out',
        amount: between(2500, 4500, 100),
        accountId: cash.id,
        category: 'Food & bata',
        vehicleId: rig.id,
      });
    }
    if (rand() < 0.35) {
      txn({
        date,
        kind: 'out',
        amount: between(3000, 25000, 500),
        accountId: pick([cash, bank]).id,
        category: 'Repairs',
        vehicleId: pick(rigs).id,
        note: pick(['Hydraulic hose', 'Compressor service', 'Tyre puncture', 'Welding work']),
      });
    }
    if (rand() < 0.3)
      txn({
        date,
        kind: 'out',
        amount: between(400, 1600, 100),
        accountId: cash.id,
        category: 'Toll & permit',
        vehicleId: pick(rigs).id,
      });
    if (daysAgo % 14 === 0)
      txn({
        date,
        kind: 'out',
        amount: between(40000, 70000, 5000),
        accountId: bank.id,
        category: 'Vendor payment',
        partyId: bunk.id,
        note: 'Diesel account',
      });
  }
  for (const offset of [-2, -1, 0]) {
    const { from } = monthRange(offset);
    txn({
      date: addDays(from, 4),
      kind: 'out',
      amount: 8000,
      accountId: bank.id,
      category: 'Rent',
      note: 'Godown rent',
    });
    txn({
      date: addDays(from, 9),
      kind: 'out',
      amount: 42000,
      accountId: bank.id,
      category: 'Vehicle EMI',
      vehicleId: rig2.id,
    });
  }
  for (const agent of agents.slice(0, 2)) {
    txn({
      date: addDays(t0, -20),
      kind: 'out',
      amount: 5000,
      accountId: cash.id,
      category: 'Commission',
      partyId: agent.id,
    });
  }
  txn({
    date: addDays(t0, -45),
    kind: 'transfer',
    amount: 50000,
    accountId: cash.id,
    toAccountId: bank.id,
    category: 'Transfer',
    note: 'Cash deposit',
  });

  /* Orders */
  const po1Lines = [
    { itemId: hammer.id, qty: 1, rate: hammer.cost },
    { itemId: bit65.id, qty: 4, rate: bit65.cost },
  ];
  const po1 = mk<Order>({
    orderNo: 'PO-0001',
    kind: 'purchase',
    date: addDays(t0, -40),
    partyId: tools.id,
    warehouseId: godown.id,
    lines: po1Lines,
    status: 'completed',
    completedOn: addDays(t0, -36),
    total: po1Lines.reduce((s, l) => s + l.qty * l.rate, 0),
  });
  for (const l of po1Lines) {
    stockTxns.push(
      stock({
        date: po1.completedOn!,
        kind: 'in',
        itemId: l.itemId,
        warehouseId: godown.id,
        qty: l.qty,
        rate: l.rate,
        refType: 'order',
        refId: po1.id,
      }),
    );
  }
  txn({
    date: addDays(t0, -30),
    kind: 'out',
    amount: 100000,
    accountId: bank.id,
    category: 'Vendor payment',
    partyId: tools.id,
    note: po1.orderNo,
  });

  const po2Lines = [
    { itemId: pvc7.id, qty: 1000, rate: pvc7.cost },
    { itemId: pvc10.id, qty: 100, rate: pvc10.cost },
  ];
  const po2 = mk<Order>({
    orderNo: 'PO-0002',
    kind: 'purchase',
    date: addDays(t0, -3),
    partyId: pipes.id,
    warehouseId: godown.id,
    lines: po2Lines,
    status: 'confirmed',
    total: po2Lines.reduce((s, l) => s + l.qty * l.rate, 0),
  });

  const so1Lines = [{ itemId: pvc7.id, qty: 60, rate: pvc7.price }];
  const so1 = mk<Order>({
    orderNo: 'SO-0003',
    kind: 'sales',
    date: addDays(t0, -12),
    partyId: customers[3].id,
    warehouseId: godown.id,
    lines: so1Lines,
    status: 'completed',
    completedOn: addDays(t0, -12),
    total: so1Lines.reduce((s, l) => s + l.qty * l.rate, 0),
  });
  stockTxns.push(
    stock({
      date: so1.date,
      kind: 'out',
      itemId: pvc7.id,
      warehouseId: godown.id,
      qty: 60,
      rate: pvc7.price,
      refType: 'order',
      refId: so1.id,
    }),
  );
  txn({
    date: so1.date,
    kind: 'in',
    amount: so1.total,
    accountId: upi.id,
    category: 'Sales receipt',
    partyId: customers[3].id,
    refType: 'order',
    refId: so1.id,
    note: so1.orderNo,
  });
  const orders = [po1, po2, so1];

  /* ---------------- Jobs, GST quotations & invoices, AMC ---------------- */

  const counters: Record<string, number> = {};
  const docNo = (kind: DocKind, date: string) => {
    const fy = fyShort(date);
    const key = `${kind}:${fy}`;
    counters[key] = (counters[key] ?? 0) + 1;
    return `${settings.docPrefixes[kind]}/${fy}/${String(counters[key]).padStart(4, '0')}`;
  };
  /** A time on `date`, never later than now (today's demo events must not sit in the future). */
  const at = (date: string, hour: number) =>
    new Date(Math.min(Date.now(), parseISODate(date).getTime() + hour * 3_600_000)).toISOString();

  /* Approximate village positions around Madanapalle (demo pins, jittered per job). */
  const geo: Record<string, [number, number]> = {
    Vayalpad: [13.648, 78.632],
    Kalikiri: [13.635, 78.795],
    'B. Kothakota': [13.659, 78.27],
    Thamballapalle: [13.697, 78.205],
    Mulakalacheruvu: [13.832, 78.325],
    Nimmanapalle: [13.505, 78.565],
    Peddamandyam: [13.792, 78.432],
    Gurramkonda: [13.781, 78.585],
    Ramasamudram: [13.381, 78.433],
    Chowdepalle: [13.352, 78.618],
    Madanapalle: [13.551, 78.503],
    Punganur: [13.367, 78.574],
  };
  const pin = (place: string) => {
    const [lat, lng] = geo[place] ?? geo['Madanapalle'];
    return { lat: +(lat + (rand() - 0.5) * 0.04).toFixed(5), lng: +(lng + (rand() - 0.5) * 0.04).toFixed(5) };
  };

  const gst = settings.defaultGstRate;
  /** Stored GST totals for a document (computeTax also returns a per-rate breakdown we don't store). */
  const docTotals = (lines: TaxLine[]) => {
    const t = computeTax(lines, false);
    return { taxable: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: t.igst, roundOff: t.roundOff, total: t.total };
  };
  const stageName = (s: JobStage) => (s === 'in_progress' ? 'In progress' : s.charAt(0).toUpperCase() + s.slice(1));
  const linesFor = (type: ServiceType, depth: number): TaxLine[] => {
    switch (type) {
      case 'drilling':
        return [
          { description: 'Borewell drilling 6.5" (per ft)', qty: depth, unit: 'ft', rate: 95, gstRate: gst },
          { description: '7" PVC casing pipe', hsn: '3917', qty: 60, unit: 'ft', rate: 380, gstRate: gst },
          { description: 'Transport & crew bata', qty: 1, rate: 2500, gstRate: gst },
        ];
      case 'flushing':
        return [{ description: 'Borewell flushing with compressor', qty: 1, rate: 9500, gstRate: gst }];
      case 'pump_install':
        return [
          { description: 'Submersible pump set 1.5 HP', hsn: '8413', qty: 1, unit: 'nos', rate: 21500, gstRate: gst },
          { description: 'HDPE pipe 1.25"', hsn: '3917', qty: 200, unit: 'ft', rate: 38, gstRate: gst },
          { description: 'Installation, cable & starter wiring', qty: 1, rate: 3500, gstRate: gst },
        ];
      case 'pump_repair':
        return [
          { description: 'Pump servicing labour', qty: 1, rate: 1800, gstRate: gst },
          { description: 'Bearing & seal kit', hsn: '8413', qty: 1, unit: 'set', rate: 1400, gstRate: gst },
        ];
      case 'motor_rewind':
        return [
          { description: 'Motor rewinding 5 HP', qty: 1, rate: 4800, gstRate: gst },
          { description: 'Copper winding wire', qty: 2, unit: 'kg', rate: 950, gstRate: gst },
        ];
      case 'pipe_work':
        return [
          { description: 'GI column pipe replacement', qty: 120, unit: 'ft', rate: 55, gstRate: gst },
          { description: 'Labour', qty: 1, rate: 2000, gstRate: gst },
        ];
      default:
        return [{ description: 'Service charge', qty: 1, rate: 1500, gstRate: gst }];
    }
  };
  const layersFor = (depth: number): DrillingLayer[] => {
    const soil = between(15, 40, 5);
    const weathered = soil + between(30, 80, 10);
    const firstWater = Math.min(depth - 60, weathered + between(80, 200, 10));
    return [
      { fromFt: 0, toFt: soil, formation: pick(['Red soil', 'Top soil', 'Black cotton soil']), casing: '7" PVC' },
      { fromFt: soil, toFt: weathered, formation: 'Weathered rock', casing: '7" PVC' },
      {
        fromFt: weathered,
        toFt: firstWater,
        formation: 'Hard rock',
        yieldGph: rand() < 0.5 ? between(200, 600, 50) : undefined,
      },
      {
        fromFt: firstWater,
        toFt: depth,
        formation: pick(['Fractured rock', 'Granite', 'Charnockite']),
        yieldGph: between(600, 2400, 100),
      },
    ];
  };
  const estimateFor = (type: ServiceType): number =>
    ({
      drilling: 65000,
      flushing: 11000,
      pump_install: 40000,
      pump_repair: 3800,
      motor_rewind: 7900,
      pipe_work: 10200,
      amc_visit: 0,
      other: 1800,
    })[type];

  const jobs: Job[] = [];
  const quotations: Quotation[] = [];
  const invoices: Invoice[] = [];
  const jobCustomers = [...customers, ...firms];
  const drillers = [employees[0], employees[4]];

  /* stage, work, created (days ago), scheduled (days from today) */
  const plan: [JobStage, ServiceType, number, number | null][] = [
    ['paid', 'drilling', 62, -56],
    ['paid', 'pump_install', 52, -47],
    ['paid', 'motor_rewind', 44, -41],
    ['paid', 'drilling', 36, -31],
    ['paid', 'pipe_work', 29, -26],
    ['invoiced', 'drilling', 34, -28],
    ['invoiced', 'pump_repair', 19, -16],
    ['invoiced', 'pump_install', 5, -2],
    ['completed', 'drilling', 12, -4],
    ['completed', 'motor_rewind', 6, -2],
    ['in_progress', 'drilling', 7, 0],
    ['in_progress', 'pump_repair', 3, 0],
    ['scheduled', 'pump_install', 5, 0],
    ['scheduled', 'drilling', 6, 1],
    ['scheduled', 'pipe_work', 4, 2],
    ['scheduled', 'motor_rewind', 2, 4],
    ['approved', 'drilling', 4, null],
    ['approved', 'pump_install', 3, null],
    ['quotation', 'drilling', 3, null],
    ['quotation', 'pump_install', 2, null],
    ['quotation', 'motor_rewind', 2, null],
    ['inquiry', 'drilling', 1, null],
    ['inquiry', 'pump_repair', 0, null],
    ['inquiry', 'flushing', 0, null],
  ];

  plan.forEach(([stage, serviceType, createdAgo, schedIn], i) => {
    const customer = jobCustomers[(i * 7) % jobCustomers.length];
    const created = addDays(t0, -createdAgo);
    const sIdx = JOB_STAGES.indexOf(stage);
    const drilling = serviceType === 'drilling';
    const rig = rigs[i % 2];
    const technician = drilling
      ? drillers[i % 2]
      : serviceType === 'motor_rewind' || serviceType === 'pump_repair'
        ? ismail
        : prasad;
    const scheduledDate = schedIn === null ? undefined : addDays(t0, schedIn);
    const depth = drilling ? between(320, 780, 10) : 0;
    const site: { lat?: number; lng?: number } = stage === 'inquiry' && i % 2 ? {} : pin(customer.place ?? '');
    const doneOn = sIdx >= JOB_STAGES.indexOf('completed') ? addDays(scheduledDate ?? created, 1) : undefined;

    /* timeline: one event per stage reached, spread from creation to the work date */
    const history: JobEvent[] = [{ at: at(created, 8), kind: 'created', text: 'Job created' }];
    const workDay = doneOn ?? scheduledDate ?? t0;
    const span = Math.max(0, daysBetween(created, workDay < t0 ? workDay : t0));
    for (let s = 1; s <= sIdx; s++) {
      const st = JOB_STAGES[s];
      const day = addDays(created, Math.round((span * s) / sIdx));
      if (st === 'scheduled')
        history.push({ at: at(day, 8 + s), kind: 'assigned', text: `Assigned to ${technician.name}` });
      if (st === 'in_progress' && site.lat) {
        history.push({
          at: at(day, 8 + s),
          kind: 'checkin',
          text: 'Checked in at the site pin',
          lat: site.lat,
          lng: site.lng,
        });
      }
      history.push({ at: at(day, 8.5 + s), kind: 'stage', stage: st, text: `Moved to ${stageName(st)}` });
    }

    const job = mk<Job>({
      jobNo: docNo('job', created),
      customerId: customer.id,
      serviceType,
      stage,
      priority: i % 6 === 2 ? 'urgent' : i % 5 === 1 ? 'high' : 'normal',
      place: customer.place ?? '',
      description: drilling
        ? `New borewell, expected ${between(400, 800, 50)} ft`
        : serviceType === 'pump_install'
          ? 'Fix submersible pump in existing bore'
          : serviceType === 'flushing'
            ? 'Low yield, needs flushing'
            : 'Pump not lifting water',
      scheduledDate,
      technicianId: sIdx >= JOB_STAGES.indexOf('scheduled') ? technician.id : undefined,
      vehicleId: drilling ? rig.id : undefined,
      ...site,
      estimate: estimateFor(serviceType),
      notes: drilling && sIdx >= 3 ? 'Carry 7" casing and a spare hammer bit.' : undefined,
      drilling: drilling && sIdx >= JOB_STAGES.indexOf('in_progress') ? layersFor(depth) : [],
      waterTest:
        drilling && doneOn
          ? {
              date: doneOn,
              tds: between(380, 1200, 10),
              ph: +(6.8 + rand() * 1.2).toFixed(1),
              hardness: between(180, 520, 10),
            }
          : undefined,
      completedOn: doneOn,
      history,
    });
    job.createdAt = at(created, 8);
    job.updatedAt = history.at(-1)!.at;
    jobs.push(job);

    if (sIdx < JOB_STAGES.indexOf('quotation')) return;
    const qDate = addDays(created, 1);
    const qLines = linesFor(serviceType, drilling ? Math.round(depth / 50) * 50 : 0);
    const quote = mk<Quotation>({
      quoteNo: docNo('quote', qDate),
      customerId: customer.id,
      jobId: job.id,
      date: qDate,
      validUntil: addDays(qDate, 15),
      lines: qLines,
      interState: false,
      status: stage === 'quotation' ? 'sent' : 'accepted',
      ...docTotals(qLines),
    });
    quotations.push(quote);

    if (sIdx < JOB_STAGES.indexOf('invoiced')) return;
    const iDate = doneOn!;
    const iLines = drilling ? linesFor('drilling', depth) : qLines.map((l) => ({ ...l }));
    const inv = mk<Invoice>({
      invoiceNo: docNo('invoice', iDate),
      customerId: customer.id,
      jobId: job.id,
      quotationId: quote.id,
      date: iDate,
      dueDate: addDays(iDate, settings.invoiceDueDays),
      lines: iLines,
      interState: false,
      ...docTotals(iLines),
    });
    invoices.push(inv);
    const paidPart = stage === 'paid' ? 1 : i % 3 === 0 ? 0.4 : 0;
    if (paidPart) {
      txn({
        date: addDays(iDate, stage === 'paid' ? between(1, 6) : 0),
        kind: 'in',
        amount: Math.round(inv.total * paidPart),
        accountId: pick(payAccounts).id,
        category: 'Invoice receipt',
        partyId: customer.id,
        refType: 'invoice',
        refId: inv.id,
        note: inv.invoiceNo,
      });
    }
  });

  /* AMC contracts: one expiring soon, one with a visit due, one fresh, one lapsed */
  const amcContracts: AmcContract[] = [];
  const contract = (
    customer: Party,
    coverage: string,
    startDate: string,
    months: number,
    frequency: AmcFrequency,
    amount: number,
  ) => {
    const endDate = addDays(addMonths(startDate, months), -1);
    const visits: AmcContract['visits'] = [];
    const step = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 }[frequency];
    let next = firstVisit(startDate, frequency, endDate);
    while (next && next < t0) {
      visits.push({ date: addDays(next, between(0, 3)), note: 'Routine service' });
      next = addMonths(next, step);
      if (next > endDate) next = undefined;
    }
    const c = mk<AmcContract>({
      contractNo: docNo('amc', startDate),
      customerId: customer.id,
      place: customer.place ?? '',
      coverage,
      startDate,
      endDate,
      frequency,
      amount,
      nextVisit: next,
      visits,
      cancelled: false,
    });
    amcContracts.push(c);
    return c;
  };
  const amcA = contract(
    apartments,
    '2 borewells with 7.5 HP submersible pumps',
    addDays(addMonths(t0, -12), 22),
    12,
    'quarterly',
    18000,
  );
  const amcB = contract(
    riceMill,
    '10 HP submersible pump, starter panel and borewell',
    addMonths(t0, -4),
    12,
    'monthly',
    24000,
  );
  contract(farms, '3 farm borewells and pumps', addMonths(t0, -2), 12, 'half_yearly', 15000);
  contract(customers[8], 'Domestic borewell and 1 HP pump', addMonths(t0, -14), 12, 'yearly', 3500);

  /* The rice mill's next visit is on the board, scheduled for its due date */
  const visitDate = amcB.nextVisit ?? addDays(t0, 2);
  const visitJob = mk<Job>({
    jobNo: docNo('job', t0),
    customerId: riceMill.id,
    serviceType: 'amc_visit',
    stage: 'scheduled',
    priority: 'normal',
    place: riceMill.place ?? '',
    description: `AMC ${amcB.contractNo} service visit — ${amcB.coverage}`,
    scheduledDate: visitDate,
    technicianId: prasad.id,
    ...pin(riceMill.place ?? ''),
    estimate: 0,
    drilling: [],
    amcId: amcB.id,
    history: [
      { at: at(t0, 9), kind: 'created', text: 'Job created' },
      { at: at(t0, 9), kind: 'assigned', text: `Assigned to ${prasad.name}` },
      { at: at(t0, 9), kind: 'stage', stage: 'scheduled', text: 'Moved to scheduled' },
    ],
  });
  jobs.push(visitJob);

  /* Contract invoices, paid up front */
  for (const c of [amcA, amcB]) {
    const lines: TaxLine[] = [
      {
        description: `Annual maintenance contract ${c.contractNo} (${c.startDate} to ${c.endDate}) — ${c.coverage}`,
        qty: 1,
        rate: c.amount,
        gstRate: gst,
      },
    ];
    const inv = mk<Invoice>({
      invoiceNo: docNo('invoice', c.startDate),
      customerId: c.customerId,
      amcId: c.id,
      date: c.startDate,
      dueDate: addDays(c.startDate, settings.invoiceDueDays),
      lines,
      interState: false,
      ...docTotals(lines),
    });
    invoices.push(inv);
    txn({
      date: addDays(c.startDate, 3),
      kind: 'in',
      amount: inv.total,
      accountId: bank.id,
      category: 'Invoice receipt',
      partyId: c.customerId,
      refType: 'invoice',
      refId: inv.id,
      note: inv.invoiceNo,
    });
  }

  /* Attendance: last month and this month to date */
  const attendance: AttendanceDay[] = [];
  const lastMonth = monthRange(-1);
  for (let d = lastMonth.from; d <= t0; d = addDays(d, 1)) {
    const marks: Record<string, AttendanceMark> = {};
    for (const e of employees) {
      const r = rand();
      marks[e.id] = r < 0.86 ? 'P' : r < 0.94 ? 'H' : 'A';
    }
    attendance.push({ ...mk<AttendanceDay>({ date: d, marks }), id: d });
  }

  /* Salaries for last month, advances this month */
  const lm = lastMonth.from.slice(0, 7);
  const dim = daysInMonth(lm);
  for (const e of employees) {
    const days = attendance
      .filter((a) => a.date.startsWith(lm))
      .reduce((s, a) => s + (a.marks[e.id] === 'P' ? 1 : a.marks[e.id] === 'H' ? 0.5 : 0), 0);
    const gross = e.payType === 'daily' ? days * e.rate : Math.round((e.rate * days) / dim);
    txn({
      date: addDays(monthRange(0).from, 1),
      kind: 'out',
      amount: gross,
      accountId: bank.id,
      category: 'Salary',
      employeeId: e.id,
      vehicleId: e.vehicleId,
      refType: 'salary',
      note: `Salary ${lm}`,
    });
  }
  for (const e of employees.slice(0, 4)) {
    txn({
      date: addDays(t0, -between(1, 6)),
      kind: 'out',
      amount: between(1000, 5000, 500),
      accountId: cash.id,
      category: 'Salary advance',
      employeeId: e.id,
      refType: 'advance',
    });
  }

  return {
    schema: 1,
    settings: {
      ...settings,
      company: { ...settings.company, state: 'Andhra Pradesh' },
      nextBillNo: billNo,
      nextOrderNo: 4,
      docCounters: counters,
    },
    vehicles,
    parties,
    employees,
    attendance,
    bills: bills.reverse(),
    fuel: fuel.sort((a, b) => b.date.localeCompare(a.date)),
    accounts,
    transactions: transactions.sort((a, b) => b.date.localeCompare(a.date)),
    items,
    warehouses,
    stockTxns: stockTxns.sort((a, b) => b.date.localeCompare(a.date)),
    orders: orders.reverse(),
    jobs: jobs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    quotations: quotations.reverse(),
    invoices: invoices.sort((a, b) => b.date.localeCompare(a.date)),
    amcContracts,
  };
}
