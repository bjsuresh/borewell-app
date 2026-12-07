import { ChangeDetectionStrategy, Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationCircleOutline, trashOutline, waterOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { Employee, ID, Transaction, TxnKind } from '../../core/models';
import { LedgerService } from '../../core/services/ledger.service';
import { UiService } from '../../core/services/ui.service';
import { formatINR, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PARTY_KIND } from '../../shared/labels';
import { InrPipe } from '../../shared/pipes/inr.pipe';

interface FormModel {
  kind: TxnKind;
  date: string;
  amount: number | null;
  accountId: ID;
  toAccountId: ID;
  category: string;
  partyId: ID;
  vehicleId: ID;
  employeeId: ID;
  note: string;
}

const TRANSFER = 'Transfer';

@Component({
  selector: 'app-txn-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonFooter,
    IonButton,
    IonIcon,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonSegment,
    IonSegmentButton,
    IonTextarea,
    EmptyStateComponent,
    InrPipe,
  ],
  templateUrl: './txn-form.page.html',
  styles: `
    .kind-seg {
      max-width: 420px;
    }
    .note-card {
      display: flex;
      gap: 12px;
      align-items: flex-start;
    }
    .note-card ion-icon {
      font-size: 24px;
      color: var(--ion-color-primary);
      flex: none;
    }
    .note-card p {
      margin: 0 0 12px;
      color: var(--bt-text-2);
    }
    .ref-note {
      margin: 0 0 14px;
      font-size: 13px;
      color: var(--bt-text-2);
    }
    .ref-note a {
      color: var(--ion-color-primary);
      font-weight: 600;
    }
    .field-label {
      display: block;
      font-size: 13px;
      font-weight: 600;
      color: var(--bt-text-2);
      margin-bottom: 8px;
    }
  `,
})
export class TxnFormPage implements OnInit {
  readonly id = input<string>();
  /* Prefill from query params, e.g. /accounts/new?kind=in&partyId=…&category=Bill receipt */
  readonly kind = input<string>();
  readonly partyId = input<string>();
  readonly category = input<string>();
  readonly amount = input<string>();
  readonly note = input<string>();
  readonly vehicleId = input<string>();
  readonly employeeId = input<string>();

  private readonly db = inject(DbService);
  private readonly ledger = inject(LedgerService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly accounts = this.db.accounts.all;
  protected readonly vehicles = this.db.vehicles.all;
  protected readonly parties = computed(() => [...this.db.parties.all()].sort((a, b) => a.name.localeCompare(b.name)));
  protected readonly partyKind = PARTY_KIND;

  protected readonly editing = signal<Transaction | undefined>(undefined);
  protected readonly notFound = signal(false);
  protected m!: FormModel;

  constructor() {
    addIcons({ trashOutline, informationCircleOutline, waterOutline });
  }

  ngOnInit(): void {
    const id = this.id();
    const existing = this.db.transactions.get(id);
    this.editing.set(existing);
    this.notFound.set(!!id && !existing);

    if (existing) {
      this.m = {
        kind: existing.kind,
        date: existing.date,
        amount: existing.amount,
        accountId: existing.accountId,
        toAccountId: existing.toAccountId ?? '',
        category: existing.category,
        partyId: existing.partyId ?? '',
        vehicleId: existing.vehicleId ?? '',
        employeeId: existing.employeeId ?? '',
        note: existing.note ?? '',
      };
      return;
    }

    const kind: TxnKind = this.kind() === 'in' || this.kind() === 'transfer' ? (this.kind() as TxnKind) : 'out';
    const accounts = this.db.accounts.all();
    const amount = Number(this.amount());
    this.m = {
      kind,
      date: today(),
      amount: amount > 0 ? amount : null,
      accountId: accounts[0]?.id ?? '',
      toAccountId: accounts[1]?.id ?? '',
      category: '',
      partyId: this.partyId() ?? '',
      vehicleId: this.vehicleId() ?? '',
      employeeId: this.employeeId() ?? '',
      note: this.note() ?? '',
    };
    this.m.category = this.category() || this.categoriesFor(kind)[0] || '';
  }

  /** Category list for the current kind, keeping a prefilled/legacy value selectable. */
  protected get categoryOptions(): string[] {
    const list = this.categoriesFor(this.m.kind);
    return this.m.category && !list.includes(this.m.category) && this.m.kind !== 'transfer'
      ? [this.m.category, ...list]
      : list;
  }

  /** Active staff, plus whoever an existing entry already names. */
  protected get employees(): Employee[] {
    return this.db.employees.all().filter((e) => e.active || e.id === this.m.employeeId);
  }

  protected onKind(kind: TxnKind): void {
    this.m.kind = kind;
    const list = this.categoriesFor(kind);
    if (!list.includes(this.m.category)) this.m.category = list[0] ?? '';
    if (kind === 'transfer' && this.m.toAccountId === this.m.accountId) {
      this.m.toAccountId = this.db.accounts.all().find((a) => a.id !== this.m.accountId)?.id ?? '';
    }
  }

  protected title(): string {
    const e = this.editing();
    if (e) return e.kind === 'in' ? 'Edit receipt' : e.kind === 'out' ? 'Edit expense' : 'Edit transfer';
    return this.m.kind === 'in' ? 'Money in' : this.m.kind === 'out' ? 'Money out' : 'Transfer';
  }

  protected refLabel(t: Transaction): { text: string; link?: string[] } | null {
    switch (t.refType) {
      case 'bill': {
        const b = this.db.bills.get(t.refId);
        return b
          ? { text: `Payment against ${b.billNo}`, link: ['/bills', b.id] }
          : { text: 'Payment against a deleted bill' };
      }
      case 'invoice': {
        const inv = this.db.invoices.get(t.refId);
        return inv
          ? { text: `Payment against ${inv.invoiceNo}`, link: ['/billing/invoices', inv.id] }
          : { text: 'Payment against a deleted invoice' };
      }
      case 'order': {
        const o = this.db.orders.get(t.refId);
        return o ? { text: `Linked to ${o.orderNo}`, link: ['/orders', o.id] } : null;
      }
      case 'salary':
        return { text: `Salary payment${t.note ? ' · ' + t.note : ''}`, link: ['/payroll'] };
      case 'advance':
        return { text: 'Salary advance', link: ['/payroll'] };
      default:
        return null;
    }
  }

  protected async save(): Promise<void> {
    const m = this.m;
    const amount = Number(m.amount);
    if (!(amount > 0)) return this.ui.toast('Enter the amount', 'danger');
    if (!m.accountId) return this.ui.toast('Choose the account', 'danger');
    if (m.kind === 'transfer') {
      if (!m.toAccountId) return this.ui.toast('Choose the account the money went to', 'danger');
      if (m.toAccountId === m.accountId) return this.ui.toast('From and to accounts must differ', 'danger');
    } else if (!m.category) {
      return this.ui.toast('Choose a category', 'danger');
    }

    const transfer = m.kind === 'transfer';
    const data = {
      kind: m.kind,
      date: m.date,
      amount,
      accountId: m.accountId,
      toAccountId: transfer ? m.toAccountId : undefined,
      category: transfer ? TRANSFER : m.category,
      partyId: transfer ? undefined : m.partyId || undefined,
      vehicleId: transfer ? undefined : m.vehicleId || undefined,
      employeeId: transfer ? undefined : m.employeeId || undefined,
      note: m.note.trim() || undefined,
    };

    const e = this.editing();
    if (e) this.ledger.updateTxn(e.id, data);
    else this.ledger.addTxn(data);

    const what = transfer ? 'Transfer' : m.kind === 'in' ? 'Receipt' : 'Expense';
    await this.ui.toast(`${what} of ${formatINR(amount)} ${e ? 'updated' : 'saved'}`);
    await this.router.navigateByUrl('/accounts', { replaceUrl: true });
  }

  protected async remove(): Promise<void> {
    const t = this.editing();
    if (!t) return;
    const ok = await this.ui.confirm({
      header: 'Delete this entry?',
      message:
        t.refType === 'bill'
          ? 'The bill will show this amount as due again.'
          : t.refType === 'invoice'
            ? 'The invoice will show this amount as due again.'
            : undefined,
      okText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    this.ledger.removeTxn(t.id);
    await this.ui.toast('Entry deleted', 'medium');
    await this.router.navigateByUrl('/accounts', { replaceUrl: true });
  }

  private categoriesFor(kind: TxnKind): string[] {
    const s = this.db.settings();
    return kind === 'in' ? s.incomeCategories : kind === 'out' ? s.expenseCategories : [TRANSFER];
  }
}
