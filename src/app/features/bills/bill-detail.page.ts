import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  createOutline,
  logoWhatsapp,
  printOutline,
  shareSocialOutline,
  trashOutline,
  walletOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import { BillService } from '../../core/services/bill.service';
import { UiService } from '../../core/services/ui.service';
import { computeBill, formatINR, lineAmount, stepRateBreakdown, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { BILL_STATUS, BILL_STATUS_TONE, BORE_TYPE } from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

@Component({
  selector: 'app-bill-detail-page',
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
    IonButton,
    IonIcon,
    IonInput,
    IonSelect,
    IonSelectOption,
    EmptyStateComponent,
    InrPipe,
    NumPipe,
    DayPipe,
    LookupPipe,
  ],
  templateUrl: './bill-detail.page.html',
  styleUrl: './bill-detail.page.scss',
})
export class BillDetailPage {
  readonly id = input.required<string>();

  private readonly db = inject(DbService);
  protected readonly svc = inject(BillService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly boreType = BORE_TYPE;
  protected readonly statusLabel = BILL_STATUS;
  protected readonly statusTone = BILL_STATUS_TONE;
  protected readonly company = computed(() => this.db.settings().company);
  protected readonly accounts = this.db.accounts.all;
  protected readonly lineAmount = lineAmount;

  protected readonly bill = computed(() => this.db.bills.get(this.id()));
  protected readonly customer = computed(() => this.db.parties.get(this.bill()?.customerId));
  protected readonly vehicle = computed(() => this.db.vehicles.get(this.bill()?.vehicleId));
  protected readonly amounts = computed(() => {
    const b = this.bill();
    return b ? computeBill(b) : undefined;
  });
  protected readonly breakdown = computed(() => {
    const b = this.bill();
    return b ? stepRateBreakdown(b.depthFt, b.slabs) : { rows: [], total: 0 };
  });
  protected readonly payments = computed(() =>
    this.db.transactions
      .all()
      .filter((t) => t.refType === 'bill' && t.refId === this.id() && t.kind === 'in')
      .sort((a, b) => a.date.localeCompare(b.date)),
  );

  protected readonly showPay = signal(false);
  protected pay = {
    amount: null as number | null,
    accountId: this.db.accounts.all()[0]?.id ?? '',
    date: today(),
    note: '',
  };

  constructor() {
    addIcons({ createOutline, trashOutline, printOutline, logoWhatsapp, shareSocialOutline, walletOutline });
  }

  protected openPay(): void {
    const b = this.bill();
    if (!b) return;
    this.pay = { ...this.pay, amount: this.svc.balance(b), date: today() };
    this.showPay.set(true);
  }

  protected async receive(): Promise<void> {
    const b = this.bill();
    const amount = Number(this.pay.amount);
    if (!b || !(amount > 0)) return this.ui.toast('Enter the amount received', 'danger');
    if (!this.pay.accountId) return this.ui.toast('Choose where the money went', 'danger');
    this.svc.receivePayment(b, amount, this.pay.accountId, this.pay.date, this.pay.note.trim() || undefined);
    this.showPay.set(false);
    await this.ui.toast(`${formatINR(amount)} received`);
  }

  protected async deletePayment(id: string): Promise<void> {
    if (
      await this.ui.confirm({
        header: 'Delete this payment?',
        message: 'The amount will show as due again.',
        okText: 'Delete',
        destructive: true,
      })
    ) {
      this.db.transactions.remove(id);
    }
  }

  protected async remove(): Promise<void> {
    const b = this.bill();
    if (!b) return;
    const ok = await this.ui.confirm({
      header: `Delete ${b.billNo}?`,
      message: 'Its payments, agent diesel entry and stock movements are removed too. This cannot be undone.',
      okText: 'Delete bill',
      destructive: true,
    });
    if (!ok) return;
    this.svc.remove(b.id);
    await this.ui.toast(`${b.billNo} deleted`, 'medium');
    await this.router.navigateByUrl('/bills', { replaceUrl: true });
  }

  protected print(): void {
    window.print();
  }

  /** Plain-text slip for WhatsApp / SMS. */
  private slipText(): string {
    const b = this.bill()!;
    const a = this.amounts()!;
    const lines = [
      `*${this.company().name}*`,
      `Bill ${b.billNo} · ${b.date}`,
      `${this.customer()?.name ?? ''} · ${b.place}`,
      `${BORE_TYPE[b.boreType]} ${b.diameter}" · ${b.depthFt} ft`,
      `Drilling: ${formatINR(a.drillingAmount)}`,
      a.casingAmount ? `Casing: ${formatINR(a.casingAmount)}` : '',
      a.extrasAmount ? `Extras: ${formatINR(a.extrasAmount)}` : '',
      a.agentFuelAmount ? `Less diesel: ${formatINR(a.agentFuelAmount)}` : '',
      b.discount ? `Less discount: ${formatINR(b.discount)}` : '',
      `*Total: ${formatINR(b.total)}*`,
      `Received: ${formatINR(this.svc.received(b))}`,
      `*Balance: ${formatINR(this.svc.balance(b))}*`,
      b.waterYield ? `Water: ${b.waterYield}` : '',
    ];
    return lines.filter(Boolean).join('\n');
  }

  protected whatsapp(): void {
    const phone = (this.customer()?.phone ?? '').replace(/\D/g, '');
    const to = phone.length === 10 ? `91${phone}` : phone;
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(this.slipText())}`, '_blank', 'noopener');
  }

  protected async share(): Promise<void> {
    const text = this.slipText();
    if (navigator.share) {
      try {
        await navigator.share({ title: this.bill()?.billNo, text });
      } catch {
        /* user closed the share sheet */
      }
    } else {
      await navigator.clipboard.writeText(text);
      await this.ui.toast('Slip copied to clipboard');
    }
  }
}
