import { ChangeDetectionStrategy, Component, computed, inject, input, type OnInit, signal } from '@angular/core';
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
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { DbService } from '../../core/data/db.service';
import type { ID, ItemCategory, StockTxnKind, Warehouse } from '../../core/models';
import { StockService } from '../../core/services/stock.service';
import { UiService } from '../../core/services/ui.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import { ITEM_CATEGORY, STOCK_TXN_KIND } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

import {
  CATEGORY_ICON,
  CATEGORY_ORDER,
  MOVE_ICON,
  MOVE_TONE,
  refLink,
  registerInventoryIcons,
  signedQty,
} from './inventory.ui';

type Tab = 'items' | 'moves' | 'stores';

const PAGE = 60;

@Component({
  selector: 'app-inventory-page',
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
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    StatCardComponent,
    EmptyStateComponent,
    InrPipe,
    NumPipe,
    LookupPipe,
    DayPipe,
  ],
  templateUrl: './inventory.page.html',
  styleUrl: './inventory.page.scss',
})
export class InventoryPage implements OnInit {
  /** Optional `?tab=moves|stores` to open a specific tab. */
  // eslint-disable-next-line @angular-eslint/no-input-rename -- `tab` is the query param; the name is taken by the tab signal.
  readonly tabParam = input<string>(undefined, { alias: 'tab' });

  private readonly db = inject(DbService);
  protected readonly stock = inject(StockService);
  private readonly ui = inject(UiService);

  protected readonly categoryLabel = ITEM_CATEGORY;
  protected readonly categoryIcon = CATEGORY_ICON;
  protected readonly moveLabel = STOCK_TXN_KIND;
  protected readonly moveIcon = MOVE_ICON;
  protected readonly moveTone = MOVE_TONE;
  protected readonly refLink = refLink;
  protected readonly signedQty = signedQty;
  protected readonly moveKinds: StockTxnKind[] = ['in', 'out', 'transfer', 'adjust'];

  protected readonly tab = signal<Tab>('items');
  protected readonly query = signal('');
  protected readonly category = signal<ItemCategory | 'all'>('all');
  protected readonly moveKind = signal<StockTxnKind | 'all'>('all');
  protected readonly moveLimit = signal(PAGE);

  protected readonly warehouses = this.db.warehouses.all;
  protected readonly vehicles = this.db.vehicles.all;

  /* ---------- Items ---------- */

  protected readonly categories = computed(() => {
    const present = new Set(this.db.items.all().map((i) => i.category));
    return CATEGORY_ORDER.filter((c) => present.has(c));
  });

  protected readonly items = computed(() => {
    const q = this.query().trim().toLowerCase();
    const cat = this.category();
    return this.db.items
      .all()
      .filter((i) => (cat === 'all' || i.category === cat) && (!q || i.name.toLowerCase().includes(q)))
      .sort(
        (a, b) =>
          CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || a.name.localeCompare(b.name),
      )
      .map((item) => {
        const qty = this.stock.qty(item.id);
        return { item, qty, low: qty < item.minStock, stores: this.storeCount(item.id) };
      });
  });

  /* ---------- Movements ---------- */

  private readonly allMoves = computed(() => {
    const q = this.query().trim().toLowerCase();
    const kind = this.moveKind();
    const items = this.db.items.byId();
    return [...this.db.stockTxns.all()]
      .filter(
        (t) =>
          (kind === 'all' || t.kind === kind) &&
          (!q ||
            (items.get(t.itemId)?.name ?? '').toLowerCase().includes(q) ||
            (t.note ?? '').toLowerCase().includes(q)),
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  });
  protected readonly moves = computed(() => this.allMoves().slice(0, this.moveLimit()));
  protected readonly moreMoves = computed(() => this.allMoves().length - this.moves().length);

  /* ---------- Stores ---------- */

  protected readonly stores = computed(() =>
    this.db.warehouses.all().map((w) => {
      let count = 0;
      let value = 0;
      for (const i of this.db.items.all()) {
        const q = this.stock.qty(i.id, w.id);
        if (q > 0) {
          count++;
          value += q * i.cost;
        }
      }
      return { store: w, count, value };
    }),
  );

  /** Inline add/edit form for a store; `editingId` empty means "new". */
  protected readonly storeFormOpen = signal(false);
  protected storeForm = { editingId: '' as ID, name: '', vehicleId: '' as ID };

  protected readonly kpi = computed(() => ({
    items: this.db.items.all().length,
    value: this.stock.stockValue(),
    low: this.stock.lowStock().length,
    stores: this.db.warehouses.all().length,
  }));

  constructor() {
    registerInventoryIcons();
  }

  ngOnInit(): void {
    const t = this.tabParam();
    if (t === 'moves' || t === 'stores' || t === 'items') this.tab.set(t);
  }

  protected setTab(value: unknown): void {
    this.tab.set((value as Tab) ?? 'items');
    this.query.set('');
  }

  private storeCount(itemId: ID): number {
    const row = this.stock.levels().get(itemId);
    return row ? [...row.values()].filter((q) => q > 0).length : 0;
  }

  /* ---------- store actions ---------- */

  protected newStore(): void {
    this.storeForm = { editingId: '', name: '', vehicleId: '' };
    this.storeFormOpen.set(true);
  }

  protected editStore(w: Warehouse): void {
    this.storeForm = { editingId: w.id, name: w.name, vehicleId: w.vehicleId ?? '' };
    this.storeFormOpen.set(true);
  }

  protected async saveStore(): Promise<void> {
    const f = this.storeForm;
    const name = f.name.trim();
    if (!name) return this.ui.toast('Give the store a name', 'danger');
    const linked = f.vehicleId
      ? this.db.warehouses.all().find((w) => w.vehicleId === f.vehicleId && w.id !== f.editingId)
      : undefined;
    if (linked) return this.ui.toast(`${linked.name} is already the store for that vehicle`, 'danger');
    const data = { name, vehicleId: f.vehicleId || undefined };
    if (f.editingId) this.db.warehouses.update(f.editingId, data);
    else this.db.warehouses.add(data);
    this.storeFormOpen.set(false);
    await this.ui.toast(f.editingId ? `${name} updated` : `${name} added`);
  }

  protected async deleteStore(w: Warehouse): Promise<void> {
    const used =
      this.db.stockTxns.all().some((t) => t.warehouseId === w.id || t.toWarehouseId === w.id) ||
      this.db.orders.all().some((o) => o.warehouseId === w.id);
    if (used) return this.ui.toast(`${w.name} has stock history, so it can’t be deleted`, 'danger');
    if (this.db.warehouses.all().length <= 1) return this.ui.toast('Keep at least one store', 'danger');
    if (await this.ui.confirm({ header: `Delete ${w.name}?`, okText: 'Delete', destructive: true })) {
      this.db.warehouses.remove(w.id);
    }
  }

  protected async deleteMove(id: ID): Promise<void> {
    const ok = await this.ui.confirm({
      header: 'Delete this movement?',
      message: 'Stock on hand will be recalculated without it.',
      okText: 'Delete',
      destructive: true,
    });
    if (ok) this.stock.remove(id);
  }
}
