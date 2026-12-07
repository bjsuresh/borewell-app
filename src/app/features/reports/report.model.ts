import type { ChartGroup, ChartSeries } from '../../shared/components/bar-chart/bar-chart.component';
import type { Tone } from '../../shared/components/stat-card.component';

export type ReportKey =
  'jobs' | 'gst' | 'drilling' | 'dues' | 'bills' | 'agents' | 'fuel' | 'vehicles' | 'vendors' | 'expenses' | 'stock';

export interface ReportMeta {
  key: ReportKey;
  title: string;
  description: string;
  icon: string;
}

export const REPORTS: ReportMeta[] = [
  {
    key: 'jobs',
    title: 'Jobs & technicians',
    description: 'Jobs by service type and stage, technician performance, value done',
    icon: 'construct-outline',
  },
  {
    key: 'gst',
    title: 'GST summary',
    description: 'Taxable value, CGST, SGST and IGST by rate and month, invoice register',
    icon: 'document-text-outline',
  },
  {
    key: 'drilling',
    title: 'Drilling summary',
    description: 'Bores logged, depth and water yield by village and by rig',
    icon: 'layers-outline',
  },
  {
    key: 'dues',
    title: 'Invoice dues',
    description: 'Unpaid GST invoices by customer, with overdue ageing',
    icon: 'hourglass-outline',
  },
  {
    key: 'bills',
    title: 'Bill summary',
    description: 'Points, footage, billed, collected and due, by rig and by month',
    icon: 'receipt-outline',
  },
  {
    key: 'agents',
    title: 'Agent report',
    description: 'Points booked, commission, agent diesel and balance for each agent',
    icon: 'people-outline',
  },
  {
    key: 'fuel',
    title: 'Fuel report',
    description: 'Company and agent diesel per vehicle, average rate and feet per litre',
    icon: 'water-outline',
  },
  {
    key: 'vehicles',
    title: 'Vehicle profit',
    description: 'What each vehicle billed against its diesel and expenses',
    icon: 'bus-outline',
  },
  {
    key: 'vendors',
    title: 'Vendor report',
    description: 'Purchases, payments and what you owe each supplier',
    icon: 'storefront-outline',
  },
  {
    key: 'expenses',
    title: 'Expense report',
    description: 'Where the money went, by category and by month',
    icon: 'pie-chart-outline',
  },
  {
    key: 'stock',
    title: 'Stock summary',
    description: 'Quantity in every store, stock value and low items',
    icon: 'cube-outline',
  },
];

/** money → ₹1,23,456 · num → 1,234 · dec → 1,234.56 · pct → 12.5% · flag → Low/OK tag */
export type ColKind = 'text' | 'money' | 'num' | 'dec' | 'pct' | 'flag';

export interface ReportColumn {
  key: string;
  label: string;
  kind: ColKind;
}

export type ReportRow = Record<string, string | number>;

export interface ReportTable {
  title: string;
  caption?: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  totals?: ReportRow;
}

export interface ReportKpi {
  label: string;
  value: string;
  icon: string;
  tone: Tone;
  hint?: string;
}

export interface ReportView {
  usesPeriod: boolean;
  kpis: ReportKpi[];
  chart?: { label: string; series: ChartSeries[]; groups: ChartGroup[] };
  tables: ReportTable[];
}
