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
  cartOutline,
  checkmarkCircleOutline,
  closeCircleOutline,
  createOutline,
  cubeOutline,
  printOutline,
  sendOutline,
  trashOutline,
  walletOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import { LedgerService } from '../../core/services/ledger.service';
import { OrderService } from '../../core/services/order.service';
import { UiService } from '../../core/services/ui.service';
import { today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { ORDER_STATUS, PARTY_KIND } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

import { completeVerb, ORDER_KIND, ORDER_STATUS_TONE, paymentParams, statusText } from './orders.ui';

@Component({
  selector: 'app-order-detail-page',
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
    NumPipe,
    LookupPipe,
    DayPipe,
  ],
  templateUrl: './order-detail.page.html',
  styleUrl: './order-detail.page.scss',
})
export class OrderDetailPage {
  readonly id = input.required<string>();

  private readonly db = inject(DbService);
  private readonly svc = inject(OrderService);
  private readonly ledger = inject(LedgerService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly kindLabel = ORDER_KIND;
  protected readonly partyKind = PARTY_KIND;
  protected readonly statusTone = ORDER_STATUS_TONE;
  protected readonly company = computed(() => this.db.settings().company);

  protected readonly order = computed(() => this.db.orders.get(this.id()));
  protected readonly party = computed(() => this.db.parties.get(this.order()?.partyId));
  protected readonly status = computed(() => {
    const o = this.order();
    return o ? statusText(o, ORDER_STATUS) : '';
  });
  protected readonly lines = computed(() =>
    (this.order()?.lines ?? []).map((l) => ({ ...l, item: this.db.items.get(l.itemId), amount: l.qty * l.rate })),
  );
  protected readonly balance = computed(() => this.ledger.balanceOf(this.order()?.partyId));
  protected readonly posted = computed(
    () => this.db.stockTxns.all().filter((t) => t.refType === 'order' && t.refId === this.id()).length,
  );
  protected readonly payment = computed(() => {
    const o = this.order();
    return o ? paymentParams(o) : {};
  });

  constructor() {
    addIcons({
      cartOutline,
      checkmarkCircleOutline,
      closeCircleOutline,
      createOutline,
      cubeOutline,
      printOutline,
      sendOutline,
      trashOutline,
      walletOutline,
    });
  }

  protected verb(): string {
    const o = this.order();
    return o ? completeVerb(o.kind) : 'completed';
  }

  protected async confirmOrder(): Promise<void> {
    const o = this.order();
    if (!o) return;
    this.svc.confirm(o);
    await this.ui.toast(`${o.orderNo} confirmed`);
  }

  protected async complete(): Promise<void> {
    const o = this.order();
    if (!o) return;
    const purchase = o.kind === 'purchase';
    const ok = await this.ui.confirm({
      header: `Mark ${o.orderNo} ${this.verb()}?`,
      message: purchase
        ? `Adds the items to ${this.storeName()} and records ₹${o.total.toLocaleString('en-IN')} owed to ${this.party()?.name ?? 'the vendor'}.`
        : `Takes the items out of ${this.storeName()} and records ₹${o.total.toLocaleString('en-IN')} owed by ${this.party()?.name ?? 'the customer'}.`,
      okText: purchase ? 'Mark received' : 'Mark delivered',
    });
    if (!ok) return;
    this.svc.complete(o, today());
    await this.ui.toast(`${o.orderNo} ${this.verb()}`);
  }

  protected async cancel(): Promise<void> {
    const o = this.order();
    if (!o) return;
    const ok = await this.ui.confirm({
      header: `Cancel ${o.orderNo}?`,
      message: 'The order stays on record as cancelled.',
      okText: 'Cancel order',
      destructive: true,
    });
    if (!ok) return;
    this.svc.cancel(o);
    await this.ui.toast(`${o.orderNo} cancelled`, 'medium');
  }

  protected async remove(): Promise<void> {
    const o = this.order();
    if (!o) return;
    const ok = await this.ui.confirm({
      header: `Delete ${o.orderNo}?`,
      message:
        o.status === 'completed'
          ? 'Its stock movements are removed and the party balance changes. Payments already recorded stay in Accounts. This cannot be undone.'
          : 'This cannot be undone.',
      okText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    this.svc.remove(o.id);
    await this.ui.toast(`${o.orderNo} deleted`, 'medium');
    await this.router.navigateByUrl('/orders', { replaceUrl: true });
  }

  protected print(): void {
    window.print();
  }

  private storeName(): string {
    return this.db.warehouses.get(this.order()?.warehouseId)?.name ?? 'the store';
  }
}
