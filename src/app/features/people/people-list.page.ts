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
import { add, arrowDownOutline, arrowUpOutline, peopleOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { PartyKind } from '../../core/models';
import { LedgerService } from '../../core/services/ledger.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { PARTY_KIND } from '../../shared/labels';
import { InrPipe } from '../../shared/pipes/inr.pipe';

/** Avatar tone per kind, from the UI kit's .avatar variants. */
export const PARTY_TONE: Record<PartyKind, string> = {
  customer: '',
  agent: 'accent',
  vendor: 'neutral',
  partner: 'success',
};

@Component({
  selector: 'app-people-list-page',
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
    StatCardComponent,
    EmptyStateComponent,
    InrPipe,
  ],
  templateUrl: './people-list.page.html',
  styles: '.row-title, .row-sub { display: block; } .row-end .row-sub { margin-top: 2px; }',
})
export class PeopleListPage {
  private readonly db = inject(DbService);
  protected readonly ledger = inject(LedgerService);

  protected readonly kindLabel = PARTY_KIND;
  protected readonly tone = PARTY_TONE;
  protected readonly kind = signal<PartyKind | 'all'>('all');
  protected readonly query = signal('');

  protected readonly kindChips: { key: PartyKind | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'customer', label: 'Customers' },
    { key: 'agent', label: 'Agents' },
    { key: 'vendor', label: 'Vendors' },
    { key: 'partner', label: 'Partners' },
  ];

  protected readonly rows = computed(() => {
    const k = this.kind();
    const q = this.query().trim().toLowerCase();
    const balances = this.ledger.partyBalances();
    return this.db.parties
      .all()
      .filter(
        (p) => (k === 'all' || p.kind === k) && (!q || [p.name, p.place, p.phone].join(' ').toLowerCase().includes(q)),
      )
      .map((p) => ({ party: p, balance: balances.get(p.id) ?? 0 }))
      .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance) || a.party.name.localeCompare(b.party.name));
  });

  protected readonly kpi = computed(() => {
    const k = this.kind();
    const rows = this.db.parties.all().filter((p) => k === 'all' || p.kind === k);
    const balances = this.ledger.partyBalances();
    let receive = 0;
    let pay = 0;
    for (const p of rows) {
      const b = balances.get(p.id) ?? 0;
      if (b > 0) receive += b;
      else pay -= b;
    }
    return { receive, pay, count: rows.length };
  });

  constructor() {
    addIcons({ add, peopleOutline, arrowDownOutline, arrowUpOutline });
  }
}
