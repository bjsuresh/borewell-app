import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowDownOutline, downloadOutline, layersOutline, waterOutline, warningOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { DateRange, Job } from '../../core/models';
import { boreDepth, boreYield, JobService } from '../../core/services/job.service';
import { downloadCsv, inRange, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PeriodFilterComponent, periodRange } from '../../shared/components/period-filter.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { NumPipe } from '../../shared/pipes/inr.pipe';

import { jobDate } from './jobs.ui';

interface BoreRow {
  job: Job;
  customer: string;
  date: string;
  layers: number;
  depth: number;
  yieldGph: number;
  casingFt: number;
  tds?: number;
}

/** Feet of the bore with casing in it: the length of every band that names a casing. */
const casedFt = (j: Job): number =>
  j.drilling.reduce((s, l) => s + (l.casing ? Math.max(0, (l.toFt || 0) - (l.fromFt || 0)) : 0), 0);

/** Every bore logged on a job: depth, water struck, casing and water quality, village by village. */
@Component({
  selector: 'app-drilling-records-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    IonSearchbar,
    PeriodFilterComponent,
    StatCardComponent,
    EmptyStateComponent,
    DayPipe,
    NumPipe,
  ],
  template: `
    <ion-header class="bt-header">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-menu-button />
        </ion-buttons>
        <ion-title>Drilling log</ion-title>
        <ion-buttons slot="end">
          <ion-button [disabled]="!rows().length" (click)="exportCsv()">
            <ion-icon slot="start" name="download-outline" />
            CSV
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="page-wrap">
        <app-period-filter [(range)]="range" />

        <div class="kpi-grid section">
          <app-stat-card label="Bores logged" [value]="kpi().count + ''" icon="layers-outline" tone="accent" />
          <app-stat-card
            label="Average depth"
            [value]="(kpi().avgDepth | num) + ' ft'"
            icon="arrow-down-outline"
            tone="primary"
          />
          <app-stat-card
            label="Average yield"
            [value]="(kpi().avgYield | num) + ' GPH'"
            icon="water-outline"
            tone="success"
            hint="Bores that struck water"
          />
          <app-stat-card
            label="Dry bores"
            [value]="kpi().dry + ''"
            icon="warning-outline"
            [tone]="kpi().dry ? 'danger' : 'neutral'"
          />
        </div>

        <ion-searchbar
          class="section"
          placeholder="Search job no., customer, village or formation"
          [debounce]="150"
          (ionInput)="query.set($any($event).detail.value ?? '')"
        />

        @if (rows().length) {
          <section class="panel flush data-table-wrap section" aria-label="Drilling records">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Job no</th>
                  <th scope="col" class="l">Customer</th>
                  <th scope="col" class="l">Village</th>
                  <th scope="col">Layers</th>
                  <th scope="col">Depth ft</th>
                  <th scope="col">Yield</th>
                  <th scope="col">Casing ft</th>
                  <th scope="col">TDS</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                @for (r of rows(); track r.job.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/jobs', r.job.id]">{{ r.job.jobNo }}</a>
                    </td>
                    <td class="l">{{ r.customer }}</td>
                    <td class="l">{{ r.job.place }}</td>
                    <td>{{ r.layers }}</td>
                    <td>{{ r.depth | num }}</td>
                    <td>
                      @if (r.yieldGph) {
                        <span class="tag tag--success">{{ r.yieldGph | num }} GPH</span>
                      } @else {
                        <span class="tag tag--danger">Dry</span>
                      }
                    </td>
                    <td>{{ r.casingFt ? (r.casingFt | num) : '—' }}</td>
                    <td>{{ r.tds ?? '—' }}</td>
                    <td>{{ r.date | day }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </section>
        } @else {
          <app-empty-state
            class="section"
            icon="layers-outline"
            title="No bores logged"
            [message]="
              query()
                ? 'Nothing matches your search in this period.'
                : 'Open a drilling job and fill its drilling log to see the bore here.'
            "
          >
            <ion-button routerLink="/jobs" fill="outline">Go to jobs</ion-button>
          </app-empty-state>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .data-table .l {
      text-align: left;
    }
    .data-table a {
      color: var(--ion-color-primary);
      font-weight: 600;
      text-decoration: none;
    }
  `,
})
export class DrillingRecordsPage {
  private readonly db = inject(DbService);
  private readonly jobs = inject(JobService);

  protected readonly range = signal<DateRange>(periodRange('fy'));
  protected readonly query = signal('');

  /** Logged bores in the period, newest first. */
  private readonly bores = computed<BoreRow[]>(() => {
    const range = this.range();
    return this.jobs
      .jobs()
      .filter((j) => j.drilling.length && inRange(jobDate(j), range))
      .map((j) => ({
        job: j,
        customer: this.db.parties.get(j.customerId)?.name ?? '—',
        date: jobDate(j),
        layers: j.drilling.length,
        depth: boreDepth(j),
        yieldGph: boreYield(j),
        casingFt: casedFt(j),
        tds: j.waterTest?.tds,
      }))
      .sort((a, b) => b.date.localeCompare(a.date) || b.job.jobNo.localeCompare(a.job.jobNo));
  });

  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return this.bores();
    return this.bores().filter((r) =>
      [r.job.jobNo, r.customer, r.job.place, ...r.job.drilling.map((l) => l.formation)].some((t) =>
        t.toLowerCase().includes(q),
      ),
    );
  });

  protected readonly kpi = computed(() => {
    const rows = this.rows();
    const wet = rows.filter((r) => r.yieldGph > 0);
    const avg = (xs: number[]): number => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : 0);
    return {
      count: rows.length,
      avgDepth: avg(rows.map((r) => r.depth)),
      avgYield: avg(wet.map((r) => r.yieldGph)),
      dry: rows.length - wet.length,
    };
  });

  constructor() {
    addIcons({ arrowDownOutline, downloadOutline, layersOutline, waterOutline, warningOutline });
  }

  protected exportCsv(): void {
    downloadCsv(
      `drilling-log-${today()}`,
      [
        'Job no',
        'Date',
        'Customer',
        'Village',
        'Layers',
        'Depth ft',
        'Yield GPH',
        'Casing ft',
        'TDS ppm',
        'Formations',
      ],
      this.rows().map((r) => [
        r.job.jobNo,
        r.date,
        r.customer,
        r.job.place,
        r.layers,
        r.depth,
        r.yieldGph,
        r.casingFt,
        r.tds ?? '',
        r.job.drilling.map((l) => `${l.fromFt}-${l.toFt} ${l.formation}`).join('; '),
      ]),
    );
  }
}
