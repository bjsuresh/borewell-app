import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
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
  arrowDownOutline,
  arrowUpOutline,
  callOutline,
  createOutline,
  logoWhatsapp,
  receiptOutline,
  trashOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { Party } from '../../core/models';
import { BillService } from '../../core/services/bill.service';
import { LedgerService } from '../../core/services/ledger.service';
import { UiService } from '../../core/services/ui.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { BILL_STATUS, BILL_STATUS_TONE, PARTY_KIND } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe } from '../../shared/pipes/inr.pipe';

import { PARTY_TONE } from './people-list.page';

interface PayAction {
  label: string;
  icon: string;
  queryParams: Record<string, string | number>;
}

@Component({
  selector: 'app-person-detail-page',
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
    EmptyStateComponent,
    InrPipe,
    DayPipe,
  ],
  templateUrl: './person-detail.page.html',
  styleUrl: './person-detail.page.scss',
})
export class PersonDetailPage {
  readonly id = input.required<string>();

  private readonly db = inject(DbService);
  private readonly ledger = inject(LedgerService);
  protected readonly bills = inject(BillService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly kindLabel = PARTY_KIND;
  protected readonly tone = PARTY_TONE;
  protected readonly statusLabel = BILL_STATUS;
  protected readonly statusTone = BILL_STATUS_TONE;

  protected readonly party = computed(() => this.db.parties.get(this.id()));
  protected readonly balance = computed(() => this.ledger.balanceOf(this.id()));

  /** Chronological ledger with a running balance (positive = they owe us). */
  protected readonly entries = computed(() => {
    let running = 0;
    const all = this.ledger.partyLedgers().get(this.id()) ?? [];
    // The opening balance is stamped with the record's creation date; it always belongs first.
    const ordered = [
      ...all.filter((e) => e.label === 'Opening balance'),
      ...all.filter((e) => e.label !== 'Opening balance'),
    ];
    return ordered.map((e) => {
      running += e.debit - e.credit;
      return { ...e, running };
    });
  });

  protected readonly totals = computed(() => {
    const rows = this.entries();
    return { debit: rows.reduce((s, e) => s + e.debit, 0), credit: rows.reduce((s, e) => s + e.credit, 0) };
  });

  protected readonly partyBills = computed(() => {
    const id = this.id();
    return this.bills.bills().filter((b) => b.customerId === id || b.agentId === id);
  });

  protected readonly digits = computed(() => (this.party()?.phone ?? '').replace(/\D/g, ''));

  protected readonly actions = computed<PayAction[]>(() => {
    const p = this.party();
    if (!p) return [];
    const bal = this.balance();
    const owed = bal > 0 ? bal : 0;
    const due = bal < 0 ? -bal : 0;
    const receive = (category: string): PayAction => ({
      label: 'Receive payment',
      icon: 'arrow-down-outline',
      queryParams: { kind: 'in', partyId: p.id, category, ...(owed ? { amount: owed } : {}) },
    });
    const pay = (category: string, label = 'Pay'): PayAction => ({
      label,
      icon: 'arrow-up-outline',
      queryParams: { kind: 'out', partyId: p.id, category, ...(due ? { amount: due } : {}) },
    });
    switch (p.kind) {
      case 'customer':
        return [receive('Bill receipt')];
      case 'agent':
        return [receive('Bill receipt'), pay('Commission', 'Pay commission')];
      case 'vendor':
        return [pay('Vendor payment')];
      case 'partner':
        return [receive('Other income'), pay('Other')];
    }
  });

  constructor() {
    addIcons({
      callOutline,
      logoWhatsapp,
      createOutline,
      trashOutline,
      arrowDownOutline,
      arrowUpOutline,
      receiptOutline,
    });
  }

  protected whatsappUrl(): string {
    const d = this.digits();
    return `https://wa.me/${d.length === 10 ? '91' + d : d}`;
  }

  protected async remove(): Promise<void> {
    const p = this.party();
    if (!p) return;
    const reason = this.usage(p);
    if (reason) {
      await this.ui.toast(`${p.name} has ${reason}, so they can't be deleted`, 'danger');
      return;
    }
    const ok = await this.ui.confirm({
      header: `Delete ${p.name}?`,
      message: 'This cannot be undone.',
      okText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    this.db.parties.remove(p.id);
    await this.ui.toast(`${p.name} deleted`, 'medium');
    await this.router.navigateByUrl('/people', { replaceUrl: true });
  }

  /** Why a party can't be deleted, or '' when nothing points at them. */
  private usage(p: Party): string {
    if (this.db.bills.all().some((b) => b.customerId === p.id || b.agentId === p.id)) return 'bills';
    if (this.db.transactions.all().some((t) => t.partyId === p.id)) return 'payments';
    if (this.db.fuel.all().some((f) => f.vendorId === p.id || f.agentId === p.id)) return 'diesel entries';
    if (this.db.orders.all().some((o) => o.partyId === p.id)) return 'orders';
    return '';
  }
}
