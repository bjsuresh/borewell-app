import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonMenuButton,
  IonSearchbar,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  arrowDownOutline,
  arrowUpOutline,
  cardOutline,
  cashOutline,
  createOutline,
  phonePortraitOutline,
  swapHorizontalOutline,
  walletOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { Account, AccountKind, DateRange, Transaction, TxnKind } from '../../core/models';
import { LedgerService } from '../../core/services/ledger.service';
import { UiService } from '../../core/services/ui.service';
import { inRange, monthRange, sum } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PeriodFilterComponent } from '../../shared/components/period-filter.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { ACCOUNT_KIND, entries } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

const KIND_ICON: Record<AccountKind, string> = {
  cash: 'cash-outline',
  bank: 'card-outline',
  upi: 'phone-portrait-outline',
};

@Component({
  selector: 'app-accounts-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    IonInput,
    IonSearchbar,
    IonSelect,
    IonSelectOption,
    StatCardComponent,
    EmptyStateComponent,
    PeriodFilterComponent,
    InrPipe,
    DayPipe,
    LookupPipe,
  ],
  templateUrl: './accounts.page.html',
  styleUrl: './accounts.page.scss',
})
export class AccountsPage {
  private readonly db = inject(DbService);
  protected readonly ledger = inject(LedgerService);
  private readonly ui = inject(UiService);

  protected readonly kindIcon = KIND_ICON;
  protected readonly kindLabel = ACCOUNT_KIND;
  protected readonly kinds = entries(ACCOUNT_KIND);

  protected readonly range = signal<DateRange>(monthRange(0));
  protected readonly kind = signal<TxnKind | 'all'>('all');
  protected readonly accountId = signal('all');
  protected readonly category = signal('all');
  protected readonly query = signal('');

  protected readonly kindChips: { key: TxnKind | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'in', label: 'Money in' },
    { key: 'out', label: 'Money out' },
    { key: 'transfer', label: 'Transfers' },
  ];

  protected readonly accounts = computed(() =>
    this.db.accounts.all().map((a) => ({ account: a, balance: this.ledger.accountBalances().get(a.id) ?? 0 })),
  );

  protected readonly categories = computed(() =>
    [...new Set(this.db.transactions.all().map((t) => t.category))].sort(),
  );

  /** Period + account applied (KPIs use these, independent of the kind chip). */
  private readonly inPeriod = computed(() => {
    const acc = this.accountId();
    return this.db.transactions
      .all()
      .filter((t) => inRange(t.date, this.range()) && (acc === 'all' || t.accountId === acc || t.toAccountId === acc))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  });

  protected readonly filtered = computed(() => {
    const k = this.kind();
    const cat = this.category();
    const q = this.query().trim().toLowerCase();
    const parties = this.db.parties.byId();
    const vehicles = this.db.vehicles.byId();
    const employees = this.db.employees.byId();
    return this.inPeriod().filter((t) => {
      if (k !== 'all' && t.kind !== k) return false;
      if (cat !== 'all' && t.category !== cat) return false;
      if (!q) return true;
      const hay = [
        t.category,
        t.note,
        t.partyId ? parties.get(t.partyId)?.name : '',
        t.vehicleId ? vehicles.get(t.vehicleId)?.name : '',
        t.employeeId ? employees.get(t.employeeId)?.name : '',
        String(t.amount),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  });

  protected readonly kpi = computed(() => {
    const rows = this.inPeriod().filter((t) => t.kind !== 'transfer');
    const moneyIn = sum(
      rows.filter((t) => t.kind === 'in'),
      (t) => t.amount,
    );
    const moneyOut = sum(
      rows.filter((t) => t.kind === 'out'),
      (t) => t.amount,
    );
    return { moneyIn, moneyOut, net: moneyIn - moneyOut, count: this.inPeriod().length };
  });

  /* Inline account editor */
  protected readonly editingAccount = signal<Account | 'new' | null>(null);
  protected acc = { name: '', kind: 'cash' as AccountKind, openingBalance: null as number | null };

  constructor() {
    addIcons({
      add,
      arrowDownOutline,
      arrowUpOutline,
      swapHorizontalOutline,
      cashOutline,
      cardOutline,
      phonePortraitOutline,
      walletOutline,
      createOutline,
    });
  }

  protected newAccount(): void {
    this.acc = { name: '', kind: 'bank', openingBalance: null };
    this.editingAccount.set('new');
  }

  protected editAccount(a: Account): void {
    this.acc = { name: a.name, kind: a.kind, openingBalance: a.openingBalance };
    this.editingAccount.set(a);
  }

  protected async saveAccount(): Promise<void> {
    const name = this.acc.name.trim();
    if (!name) return this.ui.toast('Give the account a name', 'danger');
    const data = { name, kind: this.acc.kind, openingBalance: Number(this.acc.openingBalance) || 0 };
    const current = this.editingAccount();
    if (current === 'new') this.db.accounts.add(data);
    else if (current) this.db.accounts.update(current.id, data);
    this.editingAccount.set(null);
    await this.ui.toast(current === 'new' ? `${name} added` : `${name} updated`);
  }

  protected async deleteAccount(a: Account): Promise<void> {
    const used = this.db.transactions.all().some((t) => t.accountId === a.id || t.toAccountId === a.id);
    if (used) return this.ui.toast(`${a.name} has transactions, so it can't be deleted`, 'danger');
    if (await this.ui.confirm({ header: `Delete ${a.name}?`, okText: 'Delete', destructive: true })) {
      this.db.accounts.remove(a.id);
      this.editingAccount.set(null);
    }
  }

  protected link(t: Transaction): string[] {
    if (t.refType === 'fuel' && t.refId) return ['/fuel', t.refId, 'edit'];
    return ['/accounts', t.id, 'edit'];
  }

  protected icon(t: Transaction): string {
    return t.kind === 'in' ? 'arrow-down-outline' : t.kind === 'out' ? 'arrow-up-outline' : 'swap-horizontal-outline';
  }

  protected tone(t: Transaction): string {
    return t.kind === 'in' ? 'success' : t.kind === 'out' ? 'danger' : 'neutral';
  }
}
