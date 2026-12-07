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

import { DbService } from '../../core/data/db.service';
import { StockService } from '../../core/services/stock.service';
import { UiService } from '../../core/services/ui.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { ITEM_CATEGORY, STOCK_TXN_KIND } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

import { CATEGORY_ICON, MOVE_ICON, MOVE_TONE, refLink, registerInventoryIcons, signedQty } from './inventory.ui';

@Component({
  selector: 'app-item-detail-page',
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
    StatCardComponent,
    EmptyStateComponent,
    InrPipe,
    NumPipe,
    LookupPipe,
    DayPipe,
  ],
  templateUrl: './item-detail.page.html',
  styleUrl: './inventory.page.scss',
})
export class ItemDetailPage {
  readonly id = input.required<string>();

  private readonly db = inject(DbService);
  private readonly stock = inject(StockService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly categoryLabel = ITEM_CATEGORY;
  protected readonly categoryIcon = CATEGORY_ICON;
  protected readonly moveLabel = STOCK_TXN_KIND;
  protected readonly moveIcon = MOVE_ICON;
  protected readonly moveTone = MOVE_TONE;
  protected readonly refLink = refLink;
  protected readonly signedQty = signedQty;

  protected readonly item = computed(() => this.db.items.get(this.id()));
  protected readonly total = computed(() => this.stock.qty(this.id()));
  protected readonly low = computed(() => {
    const i = this.item();
    return !!i && this.total() < i.minStock;
  });

  protected readonly byStore = computed(() =>
    this.db.warehouses
      .all()
      .map((w) => ({ store: w, qty: this.stock.qty(this.id(), w.id) }))
      .sort((a, b) => b.qty - a.qty),
  );

  protected readonly moves = computed(() =>
    this.db.stockTxns
      .all()
      .filter((t) => t.itemId === this.id())
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
  );

  constructor() {
    registerInventoryIcons();
  }

  protected async remove(): Promise<void> {
    const i = this.item();
    if (!i) return;
    const used =
      this.moves().length > 0 ||
      this.db.bills.all().some((b) => b.stockUsed.some((s) => s.itemId === i.id)) ||
      this.db.orders.all().some((o) => o.lines.some((l) => l.itemId === i.id));
    if (used) {
      await this.ui.toast(`${i.name} has stock history, bills or orders, so it can’t be deleted`, 'danger');
      return;
    }
    const ok = await this.ui.confirm({
      header: `Delete ${i.name}?`,
      message: 'This cannot be undone.',
      okText: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    this.db.items.remove(i.id);
    await this.ui.toast(`${i.name} deleted`, 'medium');
    await this.router.navigateByUrl('/inventory', { replaceUrl: true });
  }
}
