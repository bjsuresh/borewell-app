import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  arrowDownOutline,
  businessOutline,
  cartOutline,
  cashOutline,
  checkmarkCircleOutline,
  constructOutline,
  cubeOutline,
  downloadOutline,
  homeOutline,
  idCardOutline,
  listOutline,
  peopleOutline,
  pieChartOutline,
  printOutline,
  receiptOutline,
  speedometerOutline,
  storefrontOutline,
  timeOutline,
  trendingDownOutline,
  trendingUpOutline,
  walletOutline,
  waterOutline,
  documentTextOutline,
  hourglassOutline,
  layersOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { DateRange } from '../../core/models';
import { formatINR, formatNumber, monthRange, parseISODate } from '../../core/utils';
import { BarChartComponent } from '../../shared/components/bar-chart/bar-chart.component';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PeriodFilterComponent } from '../../shared/components/period-filter.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';

import { ReportBuilder } from './report-builder.service';
import { REPORTS, type ColKind, type ReportTable } from './report.model';

@Component({
  selector: 'app-report-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    PeriodFilterComponent,
    StatCardComponent,
    BarChartComponent,
    EmptyStateComponent,
  ],
  templateUrl: './report.page.html',
  styleUrl: './report.page.scss',
})
export class ReportPage {
  /** Route param `:report`. */
  readonly report = input.required<string>();

  private readonly db = inject(DbService);
  private readonly builder = inject(ReportBuilder);

  protected readonly range = signal<DateRange>(monthRange(0));
  protected readonly company = computed(() => this.db.settings().company.name);
  protected readonly meta = computed(() => REPORTS.find((r) => r.key === this.report()));
  protected readonly view = computed(() => {
    const m = this.meta();
    return m ? this.builder.build(m.key, this.range()) : undefined;
  });
  protected readonly periodLabel = computed(() => {
    const { from, to } = this.range();
    if (from <= '2000-01-01') return 'All time';
    const f = (s: string) =>
      parseISODate(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    return `${f(from)} – ${f(to)}`;
  });

  constructor() {
    addIcons({
      documentTextOutline,
      hourglassOutline,
      layersOutline,
      alertCircleOutline,
      arrowDownOutline,
      businessOutline,
      cartOutline,
      cashOutline,
      checkmarkCircleOutline,
      constructOutline,
      cubeOutline,
      downloadOutline,
      homeOutline,
      idCardOutline,
      listOutline,
      peopleOutline,
      pieChartOutline,
      printOutline,
      receiptOutline,
      speedometerOutline,
      storefrontOutline,
      timeOutline,
      trendingDownOutline,
      trendingUpOutline,
      walletOutline,
      waterOutline,
    });
  }

  protected fmt(value: string | number | undefined, kind: ColKind): string {
    if (value === '' || value === undefined) return '';
    switch (kind) {
      case 'money':
        return formatINR(Number(value));
      case 'num':
        return formatNumber(Math.round(Number(value)));
      case 'dec':
        return formatNumber(Math.round(Number(value) * 100) / 100);
      case 'pct':
        return `${(Math.round(Number(value) * 10) / 10).toFixed(1)}%`;
      default:
        return String(value);
    }
  }

  protected isNegative(value: string | number | undefined, kind: ColKind): boolean {
    return kind === 'money' && typeof value === 'number' && value < 0;
  }

  protected print(): void {
    window.print();
  }

  /** CSV with raw numbers (no ₹ or grouping) so it opens cleanly in Excel or Sheets. */
  protected downloadCsv(table: ReportTable): void {
    const esc = (v: unknown) => {
      const s = v === undefined || v === null ? '' : String(v);
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const raw = (v: string | number | undefined) => (typeof v === 'number' ? Math.round(v * 100) / 100 : (v ?? ''));
    const lines = [
      table.columns.map((c) => esc(c.label)).join(','),
      ...table.rows.map((r) => table.columns.map((c) => esc(raw(r[c.key]))).join(',')),
    ];
    if (table.totals) lines.push(table.columns.map((c) => esc(raw(table.totals![c.key]))).join(','));

    const { from, to } = this.range();
    const period = this.view()?.usesPeriod && from > '2000-01-01' ? `-${from}-to-${to}` : '';
    const name = `${this.report()}-${table.title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-') + period + '.csv';

    const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
