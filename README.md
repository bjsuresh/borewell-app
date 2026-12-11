# BoreTrack — borewell business manager

A mobile-first **Angular 22 + Ionic 9 + Capacitor** app for borewell / borehole drilling businesses:
a jobs pipeline (inquiry → quotation → approved → scheduled → in progress → completed → invoiced → paid)
with drilling logs, water tests and GPS check-in, a crew calendar and site map, GST quotations and tax
invoices (CGST/SGST/IGST, UPI pay QR), AMC contracts, bills with step rates and point slips, company &
agent diesel, cash book, customers/agents/vendors, rigs, stock, orders, crew attendance and salary, and reports.

**Version 2** adds a server: a Node.js API with PostgreSQL (`server/`), company accounts, sign-ins for the
office and technicians, and the same records on every phone and computer. The app still works without a
signal: work is saved on the device first and goes up when there is a connection.

- **Version 2: <https://boretrack.onrender.com>** — create a company account, or look around with sample data.
  On the free plan the server sleeps when unused; the first visit after that takes about a minute.
- **Version 1 demo: <https://bjsuresh.github.io/borewell-app/>** — no server; sign in with PIN `1234`.

On a phone, use "Add to Home screen" to install either like an app.

> Feature scope follows the workflow shown in the *RigApp – Full software demo* video (billing with
> point slip & step rate, fuel, accounting, orders, inventory, CRM, payroll, reports). The name, look,
> code and data model here are original.

---

## Quick start

```bash
nvm use            # Node 24 (Angular 22 needs Node ≥ 22.22 or ≥ 24.15) — see .nvmrc
npm install
npm start          # http://localhost:4200
```

This runs the app without a server. Sign in with any mobile number and the demo PIN **1234**. The first run loads three months of demo data
(two rigs, agents, customers, bills, diesel, salaries). Settings → Data lets you erase it, reload it,
export a JSON backup, or import one.

| Script | What it does |
| --- | --- |
| `npm start` | Dev server with live reload |
| `npm run build` | Production build into `www/` |
| `npm run test:unit` | Unit tests (Vitest): step-rate maths, ledger and stock rules, GST, AMC dates, demo data |
| `npm run test:e2e` | Browser tests (Playwright): sign-in, a new bill, every jobs / billing / AMC page, a job note, an invoice. Needs `npx playwright install chromium` once |
| `npm run lint` | ESLint + Prettier check |

### With the server

Needs PostgreSQL 14 or newer and an empty database.

```bash
npm --prefix server ci
cp server/.env.example server/.env      # set DATABASE_URL
npm --prefix server run dev             # API on http://localhost:3000; creates its tables at start
npm start -- --define "API_BASE_URL='http://localhost:3000'"
```

| Script | What it does |
| --- | --- |
| `npm run test:server` | API tests against a real PostgreSQL. Set `TEST_DATABASE_URL` to a server used only for tests; each run makes and drops its own databases |
| `npm run test:e2e:cloud` | Browser tests of app + API + database: two devices, offline work, roles, number clashes, version 1 import. Set `CLOUD_TEST_DATABASE_URL` to an empty database used only for this |

Set `PW_CHANNEL=chrome` to run browser tests in the installed Chrome.

### Android / iOS

`npm run build` makes the app without a server. For an app that uses yours, build with
`npx ng build --define "API_BASE_URL='https://boretrack-api.onrender.com'"` instead.

```bash
npm run build
npx cap sync android      # copies www/ into the native project
npx cap open android      # opens Android Studio → Run / Build APK
```

The `android/` project is already generated with app id `com.boretrack.app` (see `capacitor.config.ts`);
change the id before publishing to the Play Store — it cannot be changed after the first release.

iOS: `npm i @capacitor/ios && npx cap add ios && npx cap open ios` (needs macOS + Xcode).

---

## Modules

| Module | Route | What it covers |
| --- | --- | --- |
| Dashboard | `/dashboard` | Month at a glance, jobs pipeline, today's jobs, field crew, AMC visits and overdue invoices, 6-month chart, rigs, balances, low stock |
| Jobs | `/jobs` | Board (one column per stage) or list; job file with stage tracker, schedule & assign, GPS pin + check-in, drilling log (bands: depth, formation, casing, yield GPH), water test (IS 10500 limits), quotations/invoices/point slip, timeline |
| Schedule | `/schedule` | Month calendar, day's jobs with reassign / move, jobs waiting to be scheduled |
| Site map | `/sites` | Every pinned job on OpenStreetMap / satellite tiles (Leaflet), filter by stage and service |
| Drilling log | `/drilling` | All logged bores: depth, layers, yield, casing, TDS — CSV export |
| AMC | `/amc` | Maintenance contracts: next visit, 30-day expiry warning, visit jobs, WhatsApp reminders, renewals, contract invoices |
| GST billing | `/billing` | Quotations and tax invoices: HSN/SAC, GST per line, CGST+SGST or IGST, round-off, UPI QR, payments, print/share, GST sales register CSV |
| Bills | `/bills` | Point slip per bore: step-rate drilling charge, casing, extras, agent diesel deduction, discount, advance, payments, WhatsApp/print |
| Fuel | `/fuel` | Company diesel (paid or on credit from the bunk) and agent diesel (linked to bills) |
| Vehicles | `/vehicles` | Rigs, compressors, support vehicles; per-vehicle profit, ft/litre |
| Accounts | `/accounts` | Cash / bank / UPI accounts, income, expenses, transfers |
| People | `/people` | Customers, agents, vendors, partners with running ledgers |
| Inventory | `/inventory` | Items, stores (godown and on-rig), stock in/out/transfer/adjust |
| Orders | `/orders` | Purchase orders (stock in, owed to vendor) and sales orders |
| Payroll | `/payroll` | Daily attendance, monthly salary sheet, advances, staff |
| Reports | `/reports` | Jobs & technicians, GST summary, drilling summary, invoice dues ageing, bills, agents, fuel, vehicles, vendors, expenses, stock — CSV export & print |
| Settings | `/settings` | Company, GST & invoices (state, UPI ID, bank, document prefixes, default GST %, due days, terms), bill numbering, step-rate table, presets, categories, theme, PIN, backup |

---

## Accounts and roles

One company has one owner. The owner signs up, then adds sign-ins under **Settings → Staff sign-ins**.

| Role | Can do |
| --- | --- |
| Owner | Everything, including company and bank details, staff sign-ins, restore and erase |
| Office | All the books. Can't change company, bank, GST or document-prefix details, or manage sign-ins |
| Technician | Only jobs assigned to them: customer contact, directions, check-in, drilling log, water test, notes, and Scheduled / In progress / Completed. No amounts |

The server enforces this; amounts are never sent to a technician's phone. New staff get a first password
from the owner and must replace it. An owner who forgets theirs uses the recovery code shown at sign-up.

## How sync works

- Every screen reads and writes the copy on the device. `core/cloud/change-tracker.ts` remembers what changed,
  and `sync.service.ts` sends it a moment later, or when the connection returns. News from others comes
  down on the same trip, every 30 seconds while the app is in use.
- Only changed fields are sent, so two people can edit different fields of one record. On the same field the
  last one wins. Job timelines, AMC visits and attendance marks from both sides are kept. A delete beats an edit.
- The server keeps bill, job, quotation, invoice, AMC and order numbers unique in a company. If two phones
  used the same number while offline, the second gets the next free one and the person is told.
- Records are stored as JSON in the `records` table; `v_jobs`, `v_bills`, `v_invoices`, `v_customers` and
  `v_transactions` show them as ordinary tables for reporting.

## Deploying version 2 on Render

`render.yaml` describes both services, on the free plan. The database is a free PostgreSQL on Neon.

1. At [neon.com](https://neon.com) create a project in **AWS Asia Pacific (Singapore)** and copy its connection string.
2. In Render: **New → Blueprint**, pick this repository and the branch, and paste the string as `DATABASE_URL`.
3. When both services are live, read `SIGNUP_CODE` under **boretrack-api → Environment**. It is needed to
   create a company, so strangers can't fill the database. Delete it to let anyone sign up.

If Render gives a service a different address, change `CORS_ORIGINS`, `API_URL` and the Content-Security-Policy
in `render.yaml` to match. Every push to the branch deploys again.

Free plan: the API sleeps after 15 minutes without use and takes about a minute to wake, and all free
services in a Render workspace share 750 hours a month.

## Project structure

```
server/
├─ migrations/               SQL, run in order when the API starts
├─ src/                      app.ts (routes), auth.ts, users.ts, sync.ts, merge.ts, technician.ts (role rules)
└─ test/                     tests against a real PostgreSQL
src/
├─ app/
│  ├─ app.config.ts          providers: router, Ionic, storage adapter
│  ├─ app.routes.ts          top-level routes (features are lazy-loaded)
│  ├─ core/                  no UI — models, data, business rules
│  │  ├─ cloud/              workspace (device / demo / cloud), API client, change tracking, sync
│  │  ├─ models/             Bill, FuelEntry, Party, Vehicle, Transaction, Item, Order, Employee…
│  │  ├─ data/
│  │  │  ├─ storage.adapter.ts   StorageAdapter interface + LocalStorageAdapter
│  │  │  ├─ collection.ts        signal-backed persisted collection (CRUD)
│  │  │  ├─ db.service.ts        all collections + settings, backup/restore
│  │  │  └─ seed.ts              default settings and demo data
│  │  ├─ services/           BillService, LedgerService, FuelService, StockService,
│  │  │                      OrderService, PayrollService, ReportService, Auth, Theme, UI
│  │  ├─ guards/             signed in, office only, owner only
│  │  └─ utils/              step-rate & bill maths, dates, ₹ formatting, ids
│  ├─ shared/                reusable UI — stat card, empty state, period filter,
│  │                         bar chart, pipes (inr, num, day, lookup), labels
│  ├─ layout/                shell (sidebar + mobile bottom bar), nav, brand mark
│  └─ features/<module>/     pages + <module>.routes.ts for each module above
├─ theme/
│  ├─ variables.scss         design tokens (light & dark) mapped onto Ionic colours
│  ├─ ui.scss                UI kit classes used by every page (panel, row, tag, chip…)
│  └─ work.scss              jobs board, stage tracker, GST document, calendar, map pins, timeline
└─ environments/             app name, storage prefix, API base URL
```

## Business rules (where the numbers come from)

- **Step rate** (`core/utils/bill-calc.util.ts`): each slab bills only the feet inside it; depth beyond
  the last slab continues at the last rate. A bill keeps a snapshot of the rates it was made with.
- **Bill total** = drilling + casing + extras − agent diesel (litres × rate) − discount.
- **Who owes the bill**: the agent when "Bill to agent" is chosen, else the customer. Commission on
  customer-paid bills is owed *to* the agent.
- **Party balance** (`LedgerService`): positive = to receive, negative = to pay. Built from opening
  balance, bills, completed orders, diesel on credit, and payments in/out.
- **Diesel**: company diesel paid at the pump also writes a "Diesel" expense; on credit it is owed to
  the bunk. Agent diesel saved on a bill is logged against the rig and netted off that bill.
- **Stock**: on hand = in − out ± transfers + adjustments, per store. Bills draw from the rig's own store;
  completed purchase orders bring stock in, completed sales orders send it out.
- **Salary**: daily staff = days × wage; monthly staff = salary × days ÷ days in month. Half days count 0.5;
  advances in the month are deducted.
- **Job stages** (`core/services/job.service.ts`): the owner can set any stage; the app only ever moves a job
  *forward* on its own — first quotation → Quotation, quotation accepted → Approved, scheduling → Scheduled,
  GPS check-in → In progress, invoice or point slip → Invoiced, invoice fully paid → Paid. Every change is
  written to the job's timeline. Completing an AMC-visit job logs the visit on its contract.
- **GST** (`core/utils/gst.util.ts`): tax is worked out per rate on that rate's taxable value. Within the
  state it is split into equal CGST and SGST halves (each rounded to paise); for an inter-state customer it is
  charged as IGST. The form ticks "another state" by itself when both GSTINs are known and their first two
  digits (the state code) differ; it can still be changed by hand. The grand total is rounded to the rupee and
  the difference printed as round-off.
- **Document numbers**: `PREFIX/FY/0001` (e.g. `INV/26-27/0001`), restarting every April; prefixes in Settings.
- **Invoices in the books**: an invoice adds to the customer's balance like a bill; money received against it
  is a receipt with `refType: 'invoice'`. Status is Paid / Part paid / Due, or Overdue after the due date.
- **AMC**: next visit = previous due date + one interval (monthly, quarterly, half-yearly, yearly), so a late
  visit doesn't push the schedule; contracts show "Expiring soon" 30 days before the end. Renewal starts the
  day after the old contract ends, for the same length.

## Upgrading from an earlier install

**Version 1 to a company account.** Sign up, then either restore a backup file made in version 1
(**Settings → Backup & data → Restore backup**) or, if version 1 was used on the same device and address,
press **Bring in version 1 data** there. Both replace what the company has on the server.

**Without a server:**

Data saved by an earlier version is kept: on first start the app adds the new (empty) jobs, quotations,
invoices and AMC collections and fills new settings with defaults. To explore the new modules with sample
data, reload the demo data from **Settings → Backup & data** (this replaces what is on the device — export a
backup first if it matters). Set your state, UPI ID and bank details under **Settings → GST & invoices**.

## Not built yet

A customer portal, licences and plans, and SMS updates. Site photos are not stored, to keep device storage small.

## Publishing without a server (GitHub Pages)

`.github/workflows/deploy-pages.yml` publishes the app at `https://<owner>.github.io/<repo>/` on every
push to `main` (or by hand: Actions → Deploy to GitHub Pages → Run workflow). It runs the unit tests,
builds with `--base-href /<repo>/` and copies `index.html` to `404.html` so links like `/jobs/…` open the
app. One-time setup: repository Settings → Pages → Source: **GitHub Actions**.

The hosted app keeps each visitor's data in their own browser, like the phone app: nothing is shared or
sent anywhere, and every new visitor starts with the demo data (PIN `1234`).
