import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButtons, IonContent, IonHeader, IonIcon, IonMenuButton, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  busOutline,
  chevronForward,
  cubeOutline,
  peopleOutline,
  pieChartOutline,
  receiptOutline,
  storefrontOutline,
  trendingDownOutline,
  trendingUpOutline,
  walletOutline,
  waterOutline,
  constructOutline,
  documentTextOutline,
  hourglassOutline,
  layersOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import { inRange, monthLabel, monthRange, sum } from '../../core/utils';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { InrPipe } from '../../shared/pipes/inr.pipe';

import { REPORTS } from './report.model';

@Component({
  selector: 'app-reports-hub-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonIcon,
    StatCardComponent,
    InrPipe,
  ],
  template: `
    <ion-header class="bt-header">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-menu-button />
        </ion-buttons>
        <ion-title>Reports</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="page-wrap">
        <p class="section-label first">{{ monthName }} so far</p>
        <div class="kpi-grid">
          <app-stat-card label="Billed" [value]="month().billed | inr" icon="trending-up-outline" tone="success" />
          <app-stat-card label="Collected" [value]="month().collected | inr" icon="wallet-outline" tone="primary" />
          <app-stat-card label="Spent" [value]="month().spent | inr" icon="trending-down-outline" tone="danger" />
          <app-stat-card
            label="Net cash"
            [value]="month().collected - month().spent | inr"
            icon="pie-chart-outline"
            [tone]="month().collected >= month().spent ? 'success' : 'danger'"
          />
        </div>

        <p class="section-label">All reports</p>
        <nav class="report-grid" aria-label="Reports">
          @for (r of reports; track r.key) {
            <a class="report-card" [routerLink]="['/reports', r.key]">
              <span class="avatar" aria-hidden="true"><ion-icon [name]="r.icon" /></span>
              <span class="report-text">
                <strong>{{ r.title }}</strong>
                <small>{{ r.description }}</small>
              </span>
              <ion-icon name="chevron-forward" class="muted" aria-hidden="true" />
            </a>
          }
        </nav>
      </div>
    </ion-content>
  `,
  styles: `
    .first {
      margin-top: 4px;
    }
    .report-grid {
      display: grid;
      gap: 12px;
    }
    @media (min-width: 768px) {
      .report-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .report-card {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 16px;
      background: var(--bt-surface);
      border: 1px solid var(--bt-border);
      border-radius: var(--bt-radius);
      box-shadow: var(--bt-shadow);
      color: inherit;
      text-decoration: none;
      transition:
        transform 0.12s,
        box-shadow 0.12s;
    }
    .report-card:hover {
      transform: translateY(-1px);
      box-shadow: var(--bt-shadow-lg);
    }
    .report-text {
      flex: 1;
      min-width: 0;
    }
    .report-text strong {
      display: block;
      font-size: 15px;
    }
    .report-text small {
      display: block;
      margin-top: 2px;
      font-size: 13px;
      color: var(--bt-text-3);
    }
  `,
})
export class ReportsHubPage {
  private readonly db = inject(DbService);
  protected readonly reports = REPORTS;

  private readonly range = monthRange(0);
  protected readonly monthName = monthLabel(this.range.from.slice(0, 7), 'long');
  protected readonly month = computed(() => {
    const txns = this.db.transactions.all().filter((t) => inRange(t.date, this.range));
    return {
      billed:
        sum(
          this.db.bills.all().filter((b) => inRange(b.date, this.range)),
          (b) => b.total,
        ) +
        sum(
          this.db.invoices.all().filter((i) => inRange(i.date, this.range)),
          (i) => i.total,
        ),
      collected: sum(
        txns.filter((t) => t.kind === 'in'),
        (t) => t.amount,
      ),
      spent: sum(
        txns.filter((t) => t.kind === 'out'),
        (t) => t.amount,
      ),
    };
  });

  constructor() {
    addIcons({
      constructOutline,
      documentTextOutline,
      hourglassOutline,
      layersOutline,
      busOutline,
      chevronForward,
      cubeOutline,
      peopleOutline,
      pieChartOutline,
      receiptOutline,
      storefrontOutline,
      trendingDownOutline,
      trendingUpOutline,
      walletOutline,
      waterOutline,
    });
  }
}
