# BoreTrack — borewell business manager

A mobile-first **Angular 22 + Ionic 9 + Capacitor** app for borewell / borehole drilling businesses:
a jobs pipeline (inquiry → quotation → approved → scheduled → in progress → completed → invoiced → paid)
with drilling logs, water tests and GPS check-in, a crew calendar and site map, GST quotations and tax
invoices (CGST/SGST/IGST, UPI pay QR), AMC contracts, bills with step rates and point slips, company &
agent diesel, cash book, customers/agents/vendors, rigs, stock, orders, crew attendance and salary, and reports.

It runs in the browser, installs on Android (Capacitor), and works offline: data is kept on the device
behind a storage adapter, so a server can be added later without touching feature code.

**Live demo: <https://bjsuresh.github.io/borewell-app/>** — sign in with PIN `1234`. It opens with sample
data, kept only in your own browser; on a phone, use "Add to Home screen" to install it like an app.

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

Sign in with any mobile number and the demo PIN **1234**. The first run loads three months of demo data
(two rigs, agents, customers, bills, diesel, salaries). Settings → Data lets you erase it, reload it,
export a JSON backup, or import one.

| Script | What it does |
| --- | --- |
| `npm start` | Dev server with live reload |
| `npm run build` | Production build into `www/` |
| `npm run test:unit` | Unit tests (Vitest): step-rate maths, ledger and stock rules, GST, AMC dates, demo data |
| `npm run test:e2e` | Browser tests (Playwright): sign-in, a new bill, every jobs / billing / AMC page, a job note, an invoice. Needs `npx playwright install chromium` once |
| `npm run lint` | ESLint + Prettier check |

### Android / iOS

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

## Project structure

```
src/
├─ app/
│  ├─ app.config.ts          providers: router, Ionic, storage adapter
│  ├─ app.routes.ts          top-level routes (features are lazy-loaded)
│  ├─ core/                  no UI — models, data, business rules
│  │  ├─ models/             Bill, FuelEntry, Party, Vehicle, Transaction, Item, Order, Employee…
│  │  ├─ data/
│  │  │  ├─ storage.adapter.ts   StorageAdapter interface + LocalStorageAdapter
│  │  │  ├─ collection.ts        signal-backed persisted collection (CRUD)
│  │  │  ├─ db.service.ts        all collections + settings, backup/restore
│  │  │  └─ seed.ts              default settings and demo data
│  │  ├─ services/           BillService, LedgerService, FuelService, StockService,
│  │  │                      OrderService, PayrollService, ReportService, Auth, Theme, UI
│  │  ├─ guards/             authGuard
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

Data saved by an earlier version is kept: on first start the app adds the new (empty) jobs, quotations,
invoices and AMC collections and fills new settings with defaults. To explore the new modules with sample
data, reload the demo data from **Settings → Backup & data** (this replaces what is on the device — export a
backup first if it matters). Set your state, UPI ID and bank details under **Settings → GST & invoices**.

## Not built yet (needs a server)

Separate technician and customer logins, a customer portal, licences and SMS updates need a backend;
see *Adding a backend* below. Site photos are not stored, to keep device storage small.

## Publishing the web app (GitHub Pages)

`.github/workflows/deploy-pages.yml` publishes the app at `https://<owner>.github.io/<repo>/` on every
push to `main` (or by hand: Actions → Deploy to GitHub Pages → Run workflow). It runs the unit tests,
builds with `--base-href /<repo>/` and copies `index.html` to `404.html` so links like `/jobs/…` open the
app. One-time setup: repository Settings → Pages → Source: **GitHub Actions**.

The hosted app keeps each visitor's data in their own browser, like the phone app: nothing is shared or
sent anywhere, and every new visitor starts with the demo data (PIN `1234`).

## Adding a backend

All reads and writes go through `DbService` → `Collection` → `StorageAdapter`. To use a server,
implement `StorageAdapter` (load collections at start-up, push writes to `environment.apiBaseUrl`) and
provide it in `app.config.ts`. Replace `AuthService.login()` with your server's OTP/password check —
the on-device PIN only keeps casual hands off a shared phone.
