import { ChangeDetectionStrategy, Component, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonInput,
  IonSegment,
  IonSegmentButton,
  IonTextarea,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { DbService } from '../../core/data/db.service';
import type { Party, PartyKind } from '../../core/models';
import { UiService } from '../../core/services/ui.service';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { PARTY_KIND, entries } from '../../shared/labels';

interface FormModel {
  name: string;
  kind: PartyKind;
  phone: string;
  place: string;
  gstin: string;
  openingBalance: number | null;
  notes: string;
}

const KINDS: PartyKind[] = ['customer', 'agent', 'vendor', 'partner'];

@Component({
  selector: 'app-person-form-page',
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
    IonInput,
    IonSegment,
    IonSegmentButton,
    IonTextarea,
    EmptyStateComponent,
  ],
  templateUrl: './person-form.page.html',
  styles: `
    .field-label {
      display: block;
      font-size: 13px;
      font-weight: 600;
      color: var(--bt-text-2);
      margin-bottom: 8px;
    }
    ion-segment {
      max-width: 480px;
    }
    .small-title {
      font-size: 17px;
      max-width: 50vw;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class PersonFormPage implements OnInit {
  readonly id = input<string>();
  /** Optional prefill from `/people/new?kind=agent`. */
  readonly kind = input<string>();

  private readonly db = inject(DbService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly kinds = entries(PARTY_KIND);
  protected readonly editing = signal<Party | undefined>(undefined);
  protected readonly notFound = signal(false);
  protected m!: FormModel;

  ngOnInit(): void {
    const id = this.id();
    const existing = this.db.parties.get(id);
    this.editing.set(existing);
    this.notFound.set(!!id && !existing);
    const kind = KINDS.includes(this.kind() as PartyKind) ? (this.kind() as PartyKind) : 'customer';
    this.m = existing
      ? {
          name: existing.name,
          kind: existing.kind,
          phone: existing.phone ?? '',
          place: existing.place ?? '',
          gstin: existing.gstin ?? '',
          openingBalance: existing.openingBalance || null,
          notes: existing.notes ?? '',
        }
      : { name: '', kind, phone: '', place: '', gstin: '', openingBalance: null, notes: '' };
  }

  protected async save(): Promise<void> {
    const m = this.m;
    const name = m.name.trim();
    if (!name) return this.ui.toast('Enter a name', 'danger');
    if (m.gstin.trim() && !/^[0-9A-Z]{15}$/i.test(m.gstin.trim()))
      return this.ui.toast('GSTIN has 15 letters and digits', 'danger');
    const data = {
      name,
      kind: m.kind,
      phone: m.phone.trim() || undefined,
      place: m.place.trim() || undefined,
      gstin: m.gstin.trim().toUpperCase() || undefined,
      openingBalance: Number(m.openingBalance) || 0,
      notes: m.notes.trim() || undefined,
    };
    const e = this.editing();
    const party = e ? this.db.parties.update(e.id, data) : this.db.parties.add(data);
    await this.ui.toast(e ? `${party.name} updated` : `${party.name} added`);
    await this.router.navigate(['/people', party.id], { replaceUrl: true });
  }
}
