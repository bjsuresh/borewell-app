import { ChangeDetectionStrategy, Component, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { DbService } from '../../core/data/db.service';
import type { ID, Item, ItemCategory } from '../../core/models';
import { StockService } from '../../core/services/stock.service';
import { UiService } from '../../core/services/ui.service';
import { today } from '../../core/utils';
import { entries, ITEM_CATEGORY } from '../../shared/labels';

interface FormModel {
  name: string;
  category: ItemCategory;
  unit: string;
  cost: number | null;
  price: number | null;
  minStock: number | null;
  /* new items only */
  openingQty: number | null;
  openingStoreId: ID;
}

const DEFAULT_UNIT: Record<ItemCategory, string> = {
  bit: 'pcs',
  hammer: 'pcs',
  rod: 'pcs',
  casing: 'ft',
  spare: 'pcs',
  oil: 'ltr',
  other: 'pcs',
};

@Component({
  selector: 'app-item-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonFooter,
    IonButton,
    IonInput,
    IonSelect,
    IonSelectOption,
  ],
  templateUrl: './item-form.page.html',
  styleUrl: './inventory-form.scss',
})
export class ItemFormPage implements OnInit {
  readonly id = input<string>();

  private readonly db = inject(DbService);
  private readonly stock = inject(StockService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly categories = entries(ITEM_CATEGORY);
  protected readonly units = ['pcs', 'ft', 'm', 'ltr', 'kg', 'set', 'box'];
  protected readonly stores = this.db.warehouses.all;
  protected readonly editing = signal<Item | undefined>(undefined);
  protected m!: FormModel;

  ngOnInit(): void {
    const i = this.db.items.get(this.id());
    this.editing.set(i);
    this.m = i
      ? {
          name: i.name,
          category: i.category,
          unit: i.unit,
          cost: i.cost,
          price: i.price,
          minStock: i.minStock,
          openingQty: null,
          openingStoreId: '',
        }
      : {
          name: '',
          category: 'bit',
          unit: 'pcs',
          cost: null,
          price: null,
          minStock: null,
          openingQty: null,
          openingStoreId: this.stock.warehouseForVehicle(undefined) ?? '',
        };
  }

  protected onCategory(c: ItemCategory): void {
    // Suggest the usual unit when the user hasn't picked one yet.
    if (!this.editing() && this.m.unit === DEFAULT_UNIT[this.m.category]) this.m.unit = DEFAULT_UNIT[c];
    this.m.category = c;
  }

  protected async save(): Promise<void> {
    const m = this.m;
    const name = m.name.trim();
    if (!name) return this.ui.toast('Enter the item name', 'danger');
    const clash = this.db.items
      .all()
      .find((i) => i.name.toLowerCase() === name.toLowerCase() && i.id !== this.editing()?.id);
    if (clash) return this.ui.toast(`“${clash.name}” already exists`, 'danger');

    const data = {
      name,
      category: m.category,
      unit: m.unit.trim() || 'pcs',
      cost: Number(m.cost) || 0,
      price: Number(m.price) || 0,
      minStock: Number(m.minStock) || 0,
    };
    const existing = this.editing();
    const item = existing ? this.db.items.update(existing.id, data) : this.db.items.add(data);

    const opening = Number(m.openingQty) || 0;
    if (!existing && opening > 0 && m.openingStoreId) {
      this.stock.post({
        date: today(),
        kind: 'in',
        itemId: item.id,
        warehouseId: m.openingStoreId,
        qty: opening,
        rate: data.cost,
        note: 'Opening stock',
      });
    }

    await this.ui.toast(existing ? `${name} updated` : `${name} added`);
    await this.router.navigate(['/inventory/items', item.id], { replaceUrl: true });
  }
}
