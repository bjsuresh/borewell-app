import { inject, Injectable } from '@angular/core';

import { DbService } from '../../core/data/db.service';
import type { Bill, DateRange, Invoice, Job } from '../../core/models';
import { BillService } from '../../core/services/bill.service';
import { BillingService } from '../../core/services/billing.service';
import { boreDepth, boreYield, isDone, JobService } from '../../core/services/job.service';
import { LedgerService } from '../../core/services/ledger.service';
import { ReportService } from '../../core/services/report.service';
import { StockService } from '../../core/services/stock.service';
import {
  computeTax,
  daysBetween,
  formatINR,
  formatINRCompact,
  formatNumber,
  inRange,
  monthKey,
  monthLabel,
  sum,
  today,
} from '../../core/utils';
import { ITEM_CATEGORY, JOB_STAGE, SERVICE_TYPE } from '../../shared/labels';

import type { ReportColumn, ReportKey, ReportRow, ReportTable, ReportView } from './report.model';

function groupBy<T>(rows: readonly T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}

/** Totals row: label in the first column, sums for the listed keys. */
function totalsOf(rows: ReportRow[], keys: string[], extra: ReportRow = {}): ReportRow {
  const t: ReportRow = { _label: 'Total' };
  for (const k of keys) t[k] = sum(rows, (r) => Number(r[k]) || 0);
  return { ...t, ...extra };
}

const ratio = (a: number, b: number) => (b ? a / b : 0);

/**
 * Builds every report from the live data. Called inside a `computed()`, so a
 * report re-renders on its own when bills, fuel or payments change.
 */
@Injectable({ providedIn: 'root' })
export class ReportBuilder {
  private readonly db = inject(DbService);
  private readonly billSvc = inject(BillService);
  private readonly ledger = inject(LedgerService);
  private readonly stock = inject(StockService);
  private readonly reports = inject(ReportService);
  private readonly billing = inject(BillingService);
  private readonly jobSvc = inject(JobService);

  build(key: ReportKey, range: DateRange): ReportView {
    switch (key) {
      case 'jobs':
        return this.jobs(range);
      case 'gst':
        return this.gst(range);
      case 'drilling':
        return this.drilling(range);
      case 'dues':
        return this.dues();
      case 'bills':
        return this.bills(range);
      case 'agents':
        return this.agents(range);
      case 'fuel':
        return this.fuel(range);
      case 'vehicles':
        return this.vehicles(range);
      case 'vendors':
        return this.vendors(range);
      case 'expenses':
        return this.expenses(range);
      case 'stock':
        return this.stockSummary();
    }
  }

  /* ---------------- Jobs & technicians ---------------- */

  private jobs(range: DateRange): ReportView {
    const all = this.db.jobs.all();
    const created = all.filter((j) => inRange(j.createdAt.slice(0, 10), range));
    const done = all.filter((j) => isDone(j) && j.completedOn && inRange(j.completedOn, range));
    const invoices = this.db.invoices.all().filter((i) => i.jobId && inRange(i.date, range));
    const invoicedByJob = new Map<string, number>();
    for (const i of invoices) invoicedByJob.set(i.jobId!, (invoicedByJob.get(i.jobId!) ?? 0) + i.total);
    const turnaround = (list: Job[]) => {
      const days = list.map((j) => daysBetween(j.createdAt.slice(0, 10), j.completedOn!));
      return days.length ? sum(days, (d) => d) / days.length : 0;
    };

    const types = Object.keys(SERVICE_TYPE) as Job['serviceType'][];
    const byType: ReportRow[] = types
      .map((t) => {
        const doneT = done.filter((j) => j.serviceType === t);
        return {
          _label: SERVICE_TYPE[t],
          created: created.filter((j) => j.serviceType === t).length,
          done: doneT.length,
          invoiced: sum(
            invoices.filter((i) => this.db.jobs.get(i.jobId)?.serviceType === t),
            (i) => i.total,
          ),
          days: turnaround(doneT),
        };
      })
      .filter((r) => r.created || r.done || r.invoiced)
      .sort((a, b) => b.invoiced - a.invoiced);

    const byTech: ReportRow[] = this.db.employees
      .all()
      .map((e) => {
        const mine = all.filter((j) => j.technicianId === e.id);
        const doneE = done.filter((j) => j.technicianId === e.id);
        return {
          _label: e.name,
          assigned: mine.filter((j) => j.scheduledDate && inRange(j.scheduledDate, range)).length,
          done: doneE.length,
          open: mine.filter((j) => j.stage === 'scheduled' || j.stage === 'in_progress').length,
          value: sum(doneE, (j) => this.jobSvc.value(j)),
        };
      })
      .filter((r) => r.assigned || r.done || r.open)
      .sort((a, b) => b.value - a.value);

    const byStage: ReportRow[] = (Object.keys(JOB_STAGE) as Job['stage'][]).map((s) => ({
      _label: JOB_STAGE[s],
      jobs: created.filter((j) => j.stage === s).length,
      value: sum(
        created.filter((j) => j.stage === s),
        (j) => this.jobSvc.value(j),
      ),
    }));
    const won = created.filter((j) => !['inquiry', 'quotation'].includes(j.stage)).length;

    return {
      usesPeriod: true,
      kpis: [
        { label: 'New jobs', value: formatNumber(created.length), icon: 'construct-outline', tone: 'primary' },
        { label: 'Completed', value: formatNumber(done.length), icon: 'checkmark-circle-outline', tone: 'success' },
        {
          label: 'Invoiced',
          value: formatINRCompact(sum(invoices, (i) => i.total)),
          icon: 'trending-up-outline',
          tone: 'accent',
        },
        {
          label: 'Won',
          value: created.length ? `${Math.round((won / created.length) * 100)}%` : '—',
          icon: 'pie-chart-outline',
          tone: 'neutral',
          hint: 'New jobs past the quotation stage',
        },
      ],
      chart: byType.length
        ? {
            label: 'Invoiced value by service type',
            series: [{ name: 'Invoiced', slot: 1 }],
            groups: byType.map((r) => ({ label: String(r['_label']), values: [Number(r['invoiced'])] })),
          }
        : undefined,
      tables: [
        {
          title: 'By service type',
          caption:
            'New = created in the period · Done = completed in the period · Days = average from creation to completion.',
          columns: [
            { key: '_label', label: 'Service', kind: 'text' },
            { key: 'created', label: 'New', kind: 'num' },
            { key: 'done', label: 'Done', kind: 'num' },
            { key: 'invoiced', label: 'Invoiced', kind: 'money' },
            { key: 'days', label: 'Days', kind: 'dec' },
          ],
          rows: byType,
          totals: totalsOf(byType, ['created', 'done', 'invoiced'], { days: '' }),
        },
        {
          title: 'Technician performance',
          caption:
            'Assigned = jobs scheduled in the period · Open = on their plate today · Value = jobs they completed.',
          columns: [
            { key: '_label', label: 'Technician', kind: 'text' },
            { key: 'assigned', label: 'Assigned', kind: 'num' },
            { key: 'done', label: 'Done', kind: 'num' },
            { key: 'open', label: 'Open now', kind: 'num' },
            { key: 'value', label: 'Value done', kind: 'money' },
          ],
          rows: byTech,
          totals: totalsOf(byTech, ['assigned', 'done', 'open', 'value']),
        },
        {
          title: 'Where new jobs stand',
          columns: [
            { key: '_label', label: 'Stage', kind: 'text' },
            { key: 'jobs', label: 'Jobs', kind: 'num' },
            { key: 'value', label: 'Value', kind: 'money' },
          ],
          rows: byStage,
          totals: totalsOf(byStage, ['jobs', 'value']),
        },
      ],
    };
  }

  /* ---------------- GST ---------------- */

  private gst(range: DateRange): ReportView {
    const invs = this.db.invoices
      .all()
      .filter((i) => inRange(i.date, range))
      .sort((a, b) => a.date.localeCompare(b.date) || a.invoiceNo.localeCompare(b.invoiceNo));
    const taxCols = ['taxable', 'cgst', 'sgst', 'igst', 'tax'];
    const money = (key: string, label: string) => ({ key, label, kind: 'money' as const });

    const rates = new Map<number, ReportRow>();
    for (const inv of invs) {
      for (const slab of computeTax(inv.lines, inv.interState).byRate) {
        const r = rates.get(slab.gstRate) ?? {
          _label: `${slab.gstRate}%`,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          tax: 0,
        };
        r['taxable'] = Number(r['taxable']) + slab.taxable;
        if (inv.interState) r['igst'] = Number(r['igst']) + slab.tax;
        else {
          r['cgst'] = Number(r['cgst']) + slab.tax / 2;
          r['sgst'] = Number(r['sgst']) + slab.tax / 2;
        }
        r['tax'] = Number(r['tax']) + slab.tax;
        rates.set(slab.gstRate, r);
      }
    }
    const byRate = [...rates].sort(([a], [b]) => a - b).map(([, r]) => r);

    const agg = (list: Invoice[]) => ({
      count: list.length,
      taxable: sum(list, (i) => i.taxable),
      cgst: sum(list, (i) => i.cgst),
      sgst: sum(list, (i) => i.sgst),
      igst: sum(list, (i) => i.igst),
      tax: sum(list, (i) => i.cgst + i.sgst + i.igst),
      total: sum(list, (i) => i.total),
    });
    const byMonth: ReportRow[] = [...groupBy(invs, (i) => monthKey(i.date))]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([m, list]) => ({ _label: monthLabel(m, 'long'), ...agg(list) }));
    const register: ReportRow[] = invs.map((i) => {
      const p = this.db.parties.get(i.customerId);
      return {
        _label: i.invoiceNo,
        date: i.date,
        customer: p?.name ?? '—',
        gstin: p?.gstin ?? '',
        taxable: i.taxable,
        cgst: i.cgst,
        sgst: i.sgst,
        igst: i.igst,
        total: i.total,
      };
    });
    const all = agg(invs);

    return {
      usesPeriod: true,
      kpis: [
        { label: 'Taxable value', value: formatINR(all.taxable), icon: 'receipt-outline', tone: 'primary' },
        { label: 'CGST + SGST', value: formatINR(all.cgst + all.sgst), icon: 'document-text-outline', tone: 'accent' },
        { label: 'IGST', value: formatINR(all.igst), icon: 'document-text-outline', tone: 'neutral' },
        {
          label: 'Invoice value',
          value: formatINR(all.total),
          icon: 'trending-up-outline',
          tone: 'success',
          hint: `${formatNumber(all.count)} invoices`,
        },
      ],
      tables: [
        {
          title: 'By GST rate',
          caption: 'Outward supplies on tax invoices dated in the period. Check against your GSTR-1 before filing.',
          columns: [
            { key: '_label', label: 'Rate', kind: 'text' },
            money('taxable', 'Taxable'),
            money('cgst', 'CGST'),
            money('sgst', 'SGST'),
            money('igst', 'IGST'),
            money('tax', 'Total tax'),
          ],
          rows: byRate,
          totals: totalsOf(byRate, taxCols),
        },
        {
          title: 'By month',
          columns: [
            { key: '_label', label: 'Month', kind: 'text' },
            { key: 'count', label: 'Invoices', kind: 'num' },
            money('taxable', 'Taxable'),
            money('cgst', 'CGST'),
            money('sgst', 'SGST'),
            money('igst', 'IGST'),
            money('total', 'Invoice value'),
          ],
          rows: byMonth,
          totals: totalsOf(byMonth, ['count', ...taxCols, 'total']),
        },
        {
          title: 'Invoice register',
          columns: [
            { key: '_label', label: 'Invoice', kind: 'text' },
            { key: 'date', label: 'Date', kind: 'text' },
            { key: 'customer', label: 'Customer', kind: 'text' },
            { key: 'gstin', label: 'GSTIN', kind: 'text' },
            money('taxable', 'Taxable'),
            money('cgst', 'CGST'),
            money('sgst', 'SGST'),
            money('igst', 'IGST'),
            money('total', 'Total'),
          ],
          rows: register,
          totals: totalsOf(register, ['taxable', 'cgst', 'sgst', 'igst', 'total'], {
            date: '',
            customer: '',
            gstin: '',
          }),
        },
      ],
    };
  }

  /* ---------------- Drilling ---------------- */

  private drilling(range: DateRange): ReportView {
    const bores = this.db.jobs
      .all()
      .filter((j) => j.drilling.length && inRange(j.completedOn ?? j.scheduledDate ?? j.createdAt.slice(0, 10), range));
    const agg = (list: Job[]) => {
      const depths = list.map(boreDepth);
      const yields = list.map(boreYield);
      return {
        bores: list.length,
        feet: sum(depths, (d) => d),
        avgDepth: list.length ? sum(depths, (d) => d) / list.length : 0,
        avgYield: list.length ? sum(yields, (y) => y) / list.length : 0,
        best: yields.length ? Math.max(...yields) : 0,
        dry: yields.filter((y) => !y).length,
      };
    };
    const cols = [
      { key: 'bores', label: 'Bores', kind: 'num' as const },
      { key: 'feet', label: 'Feet', kind: 'num' as const },
      { key: 'avgDepth', label: 'Avg depth ft', kind: 'num' as const },
      { key: 'avgYield', label: 'Avg yield GPH', kind: 'num' as const },
      { key: 'best', label: 'Best GPH', kind: 'num' as const },
      { key: 'dry', label: 'Dry', kind: 'num' as const },
    ];
    const byPlace: ReportRow[] = [...groupBy(bores, (j) => j.place || '—')]
      .map(([place, list]) => ({ _label: place, ...agg(list) }))
      .sort((a, b) => b.bores - a.bores || b.avgYield - a.avgYield);
    const byRig: ReportRow[] = [...groupBy(bores, (j) => j.vehicleId ?? '')]
      .map(([id, list]) => ({ _label: this.db.vehicles.get(id)?.name ?? 'No rig set', ...agg(list) }))
      .sort((a, b) => b.feet - a.feet);
    const all = agg(bores);
    const totalRow = (rows: ReportRow[]) =>
      totalsOf(rows, ['bores', 'feet', 'dry'], {
        avgDepth: all.avgDepth,
        avgYield: all.avgYield,
        best: all.best,
      });

    return {
      usesPeriod: true,
      kpis: [
        { label: 'Bores logged', value: formatNumber(all.bores), icon: 'layers-outline', tone: 'primary' },
        {
          label: 'Average depth',
          value: `${formatNumber(Math.round(all.avgDepth))} ft`,
          icon: 'arrow-down-outline',
          tone: 'accent',
        },
        {
          label: 'Average yield',
          value: `${formatNumber(Math.round(all.avgYield))} GPH`,
          icon: 'water-outline',
          tone: 'success',
        },
        {
          label: 'Dry bores',
          value: formatNumber(all.dry),
          icon: 'alert-circle-outline',
          tone: all.dry ? 'danger' : 'neutral',
          hint: all.bores ? `${Math.round(((all.bores - all.dry) / all.bores) * 100)}% struck water` : undefined,
        },
      ],
      tables: [
        {
          title: 'By village',
          caption: 'From the drilling logs on jobs. Yield is the sum of water struck in every band.',
          columns: [{ key: '_label', label: 'Village', kind: 'text' }, ...cols],
          rows: byPlace,
          totals: totalRow(byPlace),
        },
        {
          title: 'By rig',
          columns: [{ key: '_label', label: 'Rig', kind: 'text' }, ...cols],
          rows: byRig,
          totals: totalRow(byRig),
        },
      ],
    };
  }

  /* ---------------- Invoice dues ---------------- */

  private dues(): ReportView {
    const t0 = today();
    const open = this.billing.invoices().filter((i) => this.billing.balance(i) > 0);
    const late = (i: Invoice) => (i.dueDate ? Math.max(0, daysBetween(i.dueDate, t0)) : 0);
    const bucket = (i: Invoice) => {
      const d = late(i);
      return d === 0 ? 'current' : d <= 30 ? 'd30' : d <= 60 ? 'd60' : 'd60plus';
    };
    const byCustomer: ReportRow[] = [...groupBy(open, (i) => i.customerId)]
      .map(([id, list]) => {
        const row: ReportRow = {
          _label: this.db.parties.get(id)?.name ?? '—',
          invoices: list.length,
          current: 0,
          d30: 0,
          d60: 0,
          d60plus: 0,
          due: sum(list, (i) => this.billing.balance(i)),
          oldest: Math.max(...list.map(late)),
        };
        for (const i of list) row[bucket(i)] = Number(row[bucket(i)]) + this.billing.balance(i);
        return row;
      })
      .sort((a, b) => Number(b['due']) - Number(a['due']));
    const list: ReportRow[] = open
      .sort((a, b) => (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date))
      .map((i) => ({
        _label: i.invoiceNo,
        customer: this.db.parties.get(i.customerId)?.name ?? '—',
        date: i.date,
        dueDate: i.dueDate ?? '',
        total: i.total,
        received: this.billing.received(i),
        due: this.billing.balance(i),
        late: late(i),
      }));
    const totalDue = sum(open, (i) => this.billing.balance(i));
    const overdue = open.filter((i) => late(i) > 0);

    return {
      usesPeriod: false,
      kpis: [
        { label: 'Total due', value: formatINR(totalDue), icon: 'hourglass-outline', tone: 'accent' },
        {
          label: 'Overdue',
          value: formatINR(sum(overdue, (i) => this.billing.balance(i))),
          icon: 'alert-circle-outline',
          tone: 'danger',
          hint: `${overdue.length} invoices`,
        },
        { label: 'Open invoices', value: formatNumber(open.length), icon: 'document-text-outline', tone: 'neutral' },
        { label: 'Customers owing', value: formatNumber(byCustomer.length), icon: 'people-outline', tone: 'primary' },
      ],
      tables: [
        {
          title: 'By customer',
          caption:
            'Balance by how many days past the due date. Bills (point slips) are in the Bill summary and People.',
          columns: [
            { key: '_label', label: 'Customer', kind: 'text' },
            { key: 'invoices', label: 'Invoices', kind: 'num' },
            { key: 'current', label: 'Not yet due', kind: 'money' },
            { key: 'd30', label: '1–30 days', kind: 'money' },
            { key: 'd60', label: '31–60 days', kind: 'money' },
            { key: 'd60plus', label: '60+ days', kind: 'money' },
            { key: 'due', label: 'Total due', kind: 'money' },
            { key: 'oldest', label: 'Oldest (days late)', kind: 'num' },
          ],
          rows: byCustomer,
          totals: totalsOf(byCustomer, ['invoices', 'current', 'd30', 'd60', 'd60plus', 'due'], { oldest: '' }),
        },
        {
          title: 'Open invoices',
          columns: [
            { key: '_label', label: 'Invoice', kind: 'text' },
            { key: 'customer', label: 'Customer', kind: 'text' },
            { key: 'date', label: 'Date', kind: 'text' },
            { key: 'dueDate', label: 'Due', kind: 'text' },
            { key: 'total', label: 'Total', kind: 'money' },
            { key: 'received', label: 'Received', kind: 'money' },
            { key: 'due', label: 'Balance', kind: 'money' },
            { key: 'late', label: 'Days late', kind: 'num' },
          ],
          rows: list,
          totals: totalsOf(list, ['total', 'received', 'due'], { customer: '', date: '', dueDate: '', late: '' }),
        },
      ],
    };
  }

  /* ---------------- Bills ---------------- */

  private bills(range: DateRange): ReportView {
    const bills = this.db.bills.all().filter((b) => inRange(b.date, range));
    const agg = (list: Bill[]) => ({
      points: list.length,
      feet: sum(list, (b) => b.depthFt),
      billed: sum(list, (b) => b.total),
      received: sum(list, (b) => this.billSvc.received(b)),
      due: sum(list, (b) => this.billSvc.balance(b)),
    });
    const figures: ReportColumn[] = [
      { key: 'points', label: 'Points', kind: 'num' },
      { key: 'feet', label: 'Feet', kind: 'num' },
      { key: 'billed', label: 'Billed', kind: 'money' },
      { key: 'received', label: 'Received', kind: 'money' },
      { key: 'due', label: 'Due', kind: 'money' },
    ];
    const keys = figures.map((c) => c.key);

    const byVehicle: ReportRow[] = [...groupBy(bills, (b) => b.vehicleId)]
      .map(([id, list]) => ({ _label: this.db.vehicles.get(id)?.name ?? 'Unknown', ...agg(list) }))
      .sort((a, b) => b.billed - a.billed);
    const byMonth: ReportRow[] = [...groupBy(bills, (b) => monthKey(b.date))]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([m, list]) => ({ _label: monthLabel(m, 'long'), ...agg(list) }));
    const all = agg(bills);

    return {
      usesPeriod: true,
      kpis: [
        { label: 'Points', value: formatNumber(all.points), icon: 'receipt-outline', tone: 'accent' },
        {
          label: 'Feet drilled',
          value: formatNumber(all.feet),
          icon: 'arrow-down-outline',
          tone: 'primary',
          hint: all.points ? `${formatNumber(Math.round(all.feet / all.points))} ft avg` : undefined,
        },
        { label: 'Billed', value: formatINR(all.billed), icon: 'trending-up-outline', tone: 'success' },
        { label: 'Still due', value: formatINR(all.due), icon: 'time-outline', tone: 'danger' },
      ],
      tables: [
        {
          title: 'By rig',
          caption: 'Received and due are against the bills raised in this period.',
          columns: [{ key: '_label', label: 'Rig', kind: 'text' }, ...figures],
          rows: byVehicle,
          totals: totalsOf(byVehicle, keys),
        },
        {
          title: 'By month',
          columns: [{ key: '_label', label: 'Month', kind: 'text' }, ...figures],
          rows: byMonth,
          totals: totalsOf(byMonth, keys),
        },
      ],
    };
  }

  /* ---------------- Agents ---------------- */

  private agents(range: DateRange): ReportView {
    const bills = this.db.bills.all().filter((b) => b.agentId && inRange(b.date, range));
    const fuel = this.db.fuel.all().filter((f) => f.source === 'agent' && f.agentId && inRange(f.date, range));
    const rows: ReportRow[] = this.db.parties
      .all()
      .filter((p) => p.kind === 'agent')
      .map((a) => {
        const mine = bills.filter((b) => b.agentId === a.id);
        const diesel = fuel.filter((f) => f.agentId === a.id);
        return {
          _label: a.name,
          place: a.place ?? '',
          points: mine.length,
          feet: sum(mine, (b) => b.depthFt),
          billed: sum(
            mine.filter((b) => b.billTo === 'agent'),
            (b) => b.total,
          ),
          commission: sum(
            mine.filter((b) => b.billTo === 'customer'),
            (b) => b.agentCommission,
          ),
          litres: sum(diesel, (f) => f.litres),
          diesel: sum(diesel, (f) => f.amount),
          balance: this.ledger.balanceOf(a),
        };
      })
      .sort((a, b) => b.feet - a.feet || String(a._label).localeCompare(String(b._label)));

    const keys = ['points', 'feet', 'billed', 'commission', 'litres', 'diesel', 'balance'];
    const t = totalsOf(rows, keys);
    return {
      usesPeriod: true,
      kpis: [
        {
          label: 'Points via agents',
          value: formatNumber(Number(t['points'])),
          icon: 'receipt-outline',
          tone: 'accent',
        },
        {
          label: 'Billed to agents',
          value: formatINR(Number(t['billed'])),
          icon: 'trending-up-outline',
          tone: 'success',
        },
        {
          label: 'Agent diesel',
          value: formatINR(Number(t['diesel'])),
          icon: 'water-outline',
          tone: 'primary',
          hint: `${formatNumber(Number(t['litres']))} L`,
        },
        {
          label: 'Agents owe you (now)',
          value: formatINR(sum(rows, (r) => Math.max(0, Number(r['balance'])))),
          icon: 'wallet-outline',
          tone: 'danger',
        },
      ],
      tables: [
        {
          title: 'Per agent',
          caption: 'Balance is as of today: positive means the agent owes you, negative means you owe the agent.',
          columns: [
            { key: '_label', label: 'Agent', kind: 'text' },
            { key: 'place', label: 'Place', kind: 'text' },
            { key: 'points', label: 'Points', kind: 'num' },
            { key: 'feet', label: 'Feet', kind: 'num' },
            { key: 'billed', label: 'Billed to agent', kind: 'money' },
            { key: 'commission', label: 'Commission', kind: 'money' },
            { key: 'litres', label: 'Diesel L', kind: 'dec' },
            { key: 'diesel', label: 'Diesel ₹', kind: 'money' },
            { key: 'balance', label: 'Balance now', kind: 'money' },
          ],
          rows,
          totals: { ...t, place: '' },
        },
      ],
    };
  }

  /* ---------------- Fuel ---------------- */

  private fuel(range: DateRange): ReportView {
    const rows: ReportRow[] = this.reports
      .vehicleSummaries(range)
      .filter((s) => s.vehicle.kind === 'rig' || s.companyLitres || s.agentLitres)
      .map((s) => {
        const litres = s.companyLitres + s.agentLitres;
        return {
          _label: s.vehicle.name,
          companyLitres: s.companyLitres,
          companyDiesel: s.companyDiesel,
          agentLitres: s.agentLitres,
          agentDiesel: s.agentDiesel,
          litres,
          avgRate: ratio(s.companyDiesel + s.agentDiesel, litres),
          feet: s.feet,
          feetPerLitre: s.feetPerLitre,
        };
      });
    const t = totalsOf(rows, ['companyLitres', 'companyDiesel', 'agentLitres', 'agentDiesel', 'litres', 'feet']);
    const totalLitres = Number(t['litres']);
    t['avgRate'] = ratio(Number(t['companyDiesel']) + Number(t['agentDiesel']), totalLitres);
    t['feetPerLitre'] = ratio(Number(t['feet']), totalLitres);

    return {
      usesPeriod: true,
      kpis: [
        { label: 'Total diesel', value: `${formatNumber(totalLitres)} L`, icon: 'water-outline', tone: 'primary' },
        {
          label: 'Company diesel',
          value: formatINR(Number(t['companyDiesel'])),
          icon: 'business-outline',
          tone: 'danger',
          hint: `${formatNumber(Number(t['companyLitres']))} L`,
        },
        {
          label: 'Agent diesel',
          value: formatINR(Number(t['agentDiesel'])),
          icon: 'people-outline',
          tone: 'accent',
          hint: `${formatNumber(Number(t['agentLitres']))} L`,
        },
        {
          label: 'Feet per litre',
          value: formatNumber(Math.round(Number(t['feetPerLitre']) * 100) / 100),
          icon: 'speedometer-outline',
          tone: 'success',
          hint: `Avg ₹${formatNumber(Math.round(Number(t['avgRate']) * 100) / 100)} / L`,
        },
      ],
      tables: [
        {
          title: 'Per vehicle',
          caption: 'Agent diesel is deducted from bills, so only company diesel is a cost. Feet per litre uses both.',
          columns: [
            { key: '_label', label: 'Vehicle', kind: 'text' },
            { key: 'companyLitres', label: 'Company L', kind: 'dec' },
            { key: 'companyDiesel', label: 'Company ₹', kind: 'money' },
            { key: 'agentLitres', label: 'Agent L', kind: 'dec' },
            { key: 'agentDiesel', label: 'Agent ₹', kind: 'money' },
            { key: 'litres', label: 'Total L', kind: 'dec' },
            { key: 'avgRate', label: 'Avg ₹ / L', kind: 'dec' },
            { key: 'feet', label: 'Feet', kind: 'num' },
            { key: 'feetPerLitre', label: 'Ft / L', kind: 'dec' },
          ],
          rows,
          totals: t,
        },
      ],
    };
  }

  /* ---------------- Vehicles ---------------- */

  private vehicles(range: DateRange): ReportView {
    const summaries = this.reports.vehicleSummaries(range);
    const rows: ReportRow[] = summaries.map((s) => ({
      _label: s.vehicle.name,
      points: s.points,
      feet: s.feet,
      billed: s.billed,
      diesel: s.companyDiesel,
      expenses: s.expenses,
      profit: s.profit,
    }));
    const t = totalsOf(rows, ['points', 'feet', 'billed', 'diesel', 'expenses', 'profit']);
    const charted = summaries.filter((s) => s.billed || s.companyDiesel || s.expenses);

    return {
      usesPeriod: true,
      kpis: [
        { label: 'Billed', value: formatINRCompact(Number(t['billed'])), icon: 'trending-up-outline', tone: 'success' },
        { label: 'Diesel', value: formatINRCompact(Number(t['diesel'])), icon: 'water-outline', tone: 'primary' },
        {
          label: 'Expenses',
          value: formatINRCompact(Number(t['expenses'])),
          icon: 'construct-outline',
          tone: 'warning',
        },
        {
          label: 'Profit',
          value: formatINRCompact(Number(t['profit'])),
          icon: 'cash-outline',
          tone: Number(t['profit']) >= 0 ? 'success' : 'danger',
        },
      ],
      chart: charted.length
        ? {
            label: 'Billed against diesel and expenses for each vehicle',
            series: [
              { name: 'Billed', slot: 1 },
              { name: 'Diesel + expenses', slot: 2 },
            ],
            groups: charted.map((s) => ({ label: s.vehicle.name, values: [s.billed, s.companyDiesel + s.expenses] })),
          }
        : undefined,
      tables: [
        {
          title: 'Profit by vehicle',
          caption:
            'Only expenses tagged to a vehicle count here (bata, repairs, crew salary, EMI). Office rent and vendor payments are left out.',
          columns: [
            { key: '_label', label: 'Vehicle', kind: 'text' },
            { key: 'points', label: 'Points', kind: 'num' },
            { key: 'feet', label: 'Feet', kind: 'num' },
            { key: 'billed', label: 'Billed', kind: 'money' },
            { key: 'diesel', label: 'Diesel', kind: 'money' },
            { key: 'expenses', label: 'Expenses', kind: 'money' },
            { key: 'profit', label: 'Profit', kind: 'money' },
          ],
          rows,
          totals: t,
        },
      ],
    };
  }

  /* ---------------- Vendors ---------------- */

  private vendors(range: DateRange): ReportView {
    const rows: ReportRow[] = this.db.parties
      .all()
      .filter((p) => p.kind === 'vendor')
      .map((v) => {
        const creditFuel = this.db.fuel
          .all()
          .filter(
            (f) => f.source === 'company' && f.vendorId === v.id && !f.paidFromAccountId && inRange(f.date, range),
          );
        const orders = this.db.orders
          .all()
          .filter(
            (o) =>
              o.kind === 'purchase' &&
              o.status === 'completed' &&
              o.partyId === v.id &&
              inRange(o.completedOn ?? o.date, range),
          );
        const paid = this.db.transactions
          .all()
          .filter((t) => t.kind === 'out' && t.partyId === v.id && inRange(t.date, range));
        const fuelAmt = sum(creditFuel, (f) => f.amount);
        const orderAmt = sum(orders, (o) => o.total);
        return {
          _label: v.name,
          litres: sum(creditFuel, (f) => f.litres),
          fuel: fuelAmt,
          orders: orderAmt,
          purchases: fuelAmt + orderAmt,
          paid: sum(paid, (t) => t.amount),
          toPay: -this.ledger.balanceOf(v),
        };
      })
      .sort((a, b) => b.toPay - a.toPay);
    const t = totalsOf(rows, ['litres', 'fuel', 'orders', 'purchases', 'paid', 'toPay']);

    return {
      usesPeriod: true,
      kpis: [
        { label: 'Purchases', value: formatINR(Number(t['purchases'])), icon: 'cart-outline', tone: 'primary' },
        { label: 'Paid', value: formatINR(Number(t['paid'])), icon: 'checkmark-circle-outline', tone: 'success' },
        {
          label: 'You owe now',
          value: formatINR(sum(rows, (r) => Math.max(0, Number(r['toPay'])))),
          icon: 'alert-circle-outline',
          tone: 'danger',
        },
        { label: 'Vendors', value: formatNumber(rows.length), icon: 'storefront-outline', tone: 'neutral' },
      ],
      tables: [
        {
          title: 'Per vendor',
          caption:
            'Purchases are diesel bought on credit plus purchase orders received in this period. "To pay now" is today’s balance.',
          columns: [
            { key: '_label', label: 'Vendor', kind: 'text' },
            { key: 'litres', label: 'Credit diesel L', kind: 'dec' },
            { key: 'fuel', label: 'Credit diesel ₹', kind: 'money' },
            { key: 'orders', label: 'Purchase orders', kind: 'money' },
            { key: 'purchases', label: 'Total purchases', kind: 'money' },
            { key: 'paid', label: 'Paid', kind: 'money' },
            { key: 'toPay', label: 'To pay now', kind: 'money' },
          ],
          rows,
          totals: t,
        },
      ],
    };
  }

  /* ---------------- Expenses ---------------- */

  private expenses(range: DateRange): ReportView {
    const out = this.db.transactions.all().filter((t) => t.kind === 'out' && inRange(t.date, range));
    const total = sum(out, (t) => t.amount);

    const byCategory: ReportRow[] = [...groupBy(out, (t) => t.category || 'Other')]
      .map(([category, list]) => {
        const amount = sum(list, (t) => t.amount);
        return { _label: category, entries: list.length, amount, share: ratio(amount, total) * 100 };
      })
      .sort((a, b) => b.amount - a.amount);
    const byMonth: ReportRow[] = [...groupBy(out, (t) => monthKey(t.date))]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([m, list]) => {
        const top = [...groupBy(list, (t) => t.category)]
          .map(([c, l]) => [c, sum(l, (t) => t.amount)] as const)
          .sort((a, b) => b[1] - a[1])[0];
        return {
          _label: monthLabel(m, 'long'),
          entries: list.length,
          amount: sum(list, (t) => t.amount),
          top: top ? top[0] : '',
        };
      });
    const top = byCategory[0];
    const people = sum(
      out.filter((t) => t.category === 'Salary' || t.category === 'Salary advance'),
      (t) => t.amount,
    );

    return {
      usesPeriod: true,
      kpis: [
        { label: 'Total spent', value: formatINR(total), icon: 'trending-down-outline', tone: 'danger' },
        { label: 'Entries', value: formatNumber(out.length), icon: 'list-outline', tone: 'neutral' },
        {
          label: 'Biggest category',
          value: top ? String(top['_label']) : '—',
          icon: 'pie-chart-outline',
          tone: 'accent',
          hint: top ? formatINR(Number(top['amount'])) : undefined,
        },
        { label: 'Salary & advances', value: formatINR(people), icon: 'id-card-outline', tone: 'primary' },
      ],
      tables: [
        {
          title: 'By category',
          caption:
            'Money paid out of your accounts. Transfers between accounts are left out; diesel bought on credit shows once the bunk is paid.',
          columns: [
            { key: '_label', label: 'Category', kind: 'text' },
            { key: 'entries', label: 'Entries', kind: 'num' },
            { key: 'amount', label: 'Amount', kind: 'money' },
            { key: 'share', label: 'Share', kind: 'pct' },
          ],
          rows: byCategory,
          totals: totalsOf(byCategory, ['entries', 'amount'], { share: byCategory.length ? 100 : 0 }),
        },
        {
          title: 'By month',
          columns: [
            { key: '_label', label: 'Month', kind: 'text' },
            { key: 'entries', label: 'Entries', kind: 'num' },
            { key: 'amount', label: 'Amount', kind: 'money' },
            { key: 'top', label: 'Biggest category', kind: 'text' },
          ],
          rows: byMonth,
          totals: totalsOf(byMonth, ['entries', 'amount'], { top: '' }),
        },
      ],
    };
  }

  /* ---------------- Stock ---------------- */

  private stockSummary(): ReportView {
    const stores = this.db.warehouses.all();
    const rows: ReportRow[] = this.db.items.all().map((i) => {
      const total = this.stock.qty(i.id);
      const row: ReportRow = {
        _label: i.name,
        category: ITEM_CATEGORY[i.category],
        total,
        unit: i.unit,
        cost: i.cost,
        value: total * i.cost,
        status: total < i.minStock ? 'Low' : 'OK',
      };
      for (const w of stores) row[`w_${w.id}`] = this.stock.qty(i.id, w.id);
      return row;
    });
    const low = rows.filter((r) => r['status'] === 'Low').length;
    const value = sum(rows, (r) => Number(r['value']));
    const storeTotals: ReportRow = {};
    for (const w of stores) storeTotals[`w_${w.id}`] = '';

    const table: ReportTable = {
      title: 'Stock by store',
      caption: 'Value uses each item’s last purchase cost. "Low" means below its minimum stock.',
      columns: [
        { key: '_label', label: 'Item', kind: 'text' },
        { key: 'category', label: 'Category', kind: 'text' },
        ...stores.map((w) => ({ key: `w_${w.id}`, label: w.name, kind: 'num' as const })),
        { key: 'total', label: 'Total', kind: 'num' },
        { key: 'unit', label: 'Unit', kind: 'text' },
        { key: 'cost', label: 'Cost', kind: 'money' },
        { key: 'value', label: 'Value', kind: 'money' },
        { key: 'status', label: 'Status', kind: 'flag' },
      ],
      rows,
      totals: { _label: 'Total', category: '', ...storeTotals, total: '', unit: '', cost: '', value, status: '' },
    };

    return {
      usesPeriod: false,
      kpis: [
        { label: 'Items', value: formatNumber(rows.length), icon: 'cube-outline', tone: 'primary' },
        { label: 'Stock value', value: formatINR(value), icon: 'cash-outline', tone: 'success' },
        {
          label: 'Low items',
          value: formatNumber(low),
          icon: 'alert-circle-outline',
          tone: low ? 'danger' : 'neutral',
        },
        { label: 'Stores', value: formatNumber(stores.length), icon: 'home-outline', tone: 'neutral' },
      ],
      tables: [table],
    };
  }
}
