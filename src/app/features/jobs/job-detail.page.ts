import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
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
  add,
  callOutline,
  checkmark,
  closeCircleOutline,
  createOutline,
  documentTextOutline,
  flaskOutline,
  layersOutline,
  locateOutline,
  locationOutline,
  logoWhatsapp,
  navigateOutline,
  openOutline,
  receiptOutline,
  trashOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import { type DrillingLayer, JOB_STAGES, type JobEvent, type JobStage, type WaterTest } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { BillingService } from '../../core/services/billing.service';
import { boreDepth, boreYield, JobService, stageIndex } from '../../core/services/job.service';
import { UiService } from '../../core/services/ui.service';
import { currentPosition, daysBetween, formatLatLng, hasPin, mapsUrl, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import {
  CASINGS,
  EMPLOYEE_ROLE,
  FORMATIONS,
  INVOICE_STATUS,
  INVOICE_STATUS_TONE,
  JOB_PRIORITY,
  JOB_PRIORITY_TONE,
  JOB_STAGE,
  JOB_STAGE_COLOR,
  JOB_STAGE_TONE,
  QUOTE_STATUS,
  QUOTE_STATUS_TONE,
  SERVICE_ICON,
  SERVICE_TYPE,
} from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe, NumPipe } from '../../shared/pipes/inr.pipe';

import { ago, dateTime, SERVICE_ICONS, telUrl, whatsappUrl } from './jobs.ui';

interface LayerRow {
  fromFt: number | null;
  toFt: number | null;
  formation: string;
  casing: string;
  yieldGph: number | null;
}

interface WaterRow {
  date: string;
  tds: number | null;
  ph: number | null;
  hardness: number | null;
  remarks: string;
}

/** Reading against IS 10500 drinking-water limits: tag tone and wording. */
interface Reading {
  tone: string;
  text: string;
}

const EVENT_DOT: Record<JobEvent['kind'], string> = {
  created: 'var(--ion-color-primary)',
  stage: 'var(--ion-color-success)',
  assigned: 'var(--ion-color-secondary)',
  scheduled: '#7a5af5',
  checkin: 'var(--ion-color-tertiary)',
  note: 'var(--bt-text-3)',
};

const num = (v: number | null | undefined): number | undefined =>
  v === null || v === undefined || String(v) === '' || !Number.isFinite(Number(v)) ? undefined : Number(v);

@Component({
  selector: 'app-job-detail-page',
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
  ],
  templateUrl: './job-detail.page.html',
  styleUrl: './job-detail.page.scss',
})
export class JobDetailPage {
  readonly id = input.required<string>();

  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  protected readonly svc = inject(JobService);
  protected readonly billing = inject(BillingService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  /** Owner and office staff. A technician reports on the work but does not see amounts or reassign jobs. */
  protected readonly office = this.auth.isOffice;

  protected readonly stages = JOB_STAGES;
  protected readonly stageLabel = JOB_STAGE;
  protected readonly stageTone = JOB_STAGE_TONE;
  protected readonly stageColor = JOB_STAGE_COLOR;
  protected readonly priorityLabel = JOB_PRIORITY;
  protected readonly priorityTone = JOB_PRIORITY_TONE;
  protected readonly serviceLabel = SERVICE_TYPE;
  protected readonly serviceIcon = SERVICE_ICON;
  protected readonly roleLabel = EMPLOYEE_ROLE;
  protected readonly quoteLabel = QUOTE_STATUS;
  protected readonly quoteTone = QUOTE_STATUS_TONE;
  protected readonly invoiceLabel = INVOICE_STATUS;
  protected readonly invoiceTone = INVOICE_STATUS_TONE;
  protected readonly casings = CASINGS;
  protected readonly eventDot = EVENT_DOT;
  protected readonly dateTime = dateTime;
  protected readonly ago = ago;
  protected readonly telUrl = telUrl;
  protected readonly formatLatLng = formatLatLng;
  protected readonly mapsUrl = mapsUrl;

  protected readonly job = computed(() => this.db.jobs.get(this.id()));
  protected readonly customer = computed(() => this.db.parties.get(this.job()?.customerId));
  protected readonly technician = computed(() => this.db.employees.get(this.job()?.technicianId));
  protected readonly vehicle = computed(() => this.db.vehicles.get(this.job()?.vehicleId));
  protected readonly technicians = this.svc.technicians;

  protected readonly stageIdx = computed(() => {
    const j = this.job();
    return j ? stageIndex(j.stage) : -1;
  });
  protected readonly createdAgo = computed(() => {
    const j = this.job();
    return j ? daysBetween(j.createdAt.slice(0, 10), today()) : 0;
  });
  protected readonly pin = computed(() => {
    const j = this.job();
    return j && hasPin(j) ? { lat: j.lat!, lng: j.lng! } : null;
  });

  protected readonly quotes = computed(() => this.billing.quotes().filter((q) => q.jobId === this.id()));
  protected readonly invoices = computed(() => this.billing.invoices().filter((i) => i.jobId === this.id()));
  /** Accepted quote not yet turned into an invoice: the new invoice copies its lines. */
  protected readonly quoteToInvoice = computed(() =>
    this.quotes().find((q) => q.status === 'accepted' && !this.invoices().some((i) => i.quotationId === q.id)),
  );
  protected readonly invoiceParams = computed(() => {
    const q = this.quoteToInvoice();
    return q ? { jobId: this.id(), quoteId: q.id } : { jobId: this.id() };
  });

  protected readonly depth = computed(() => boreDepth(this.job() ?? { drilling: [] }));
  protected readonly totalYield = computed(() => boreYield(this.job() ?? { drilling: [] }));
  protected readonly isDrillingWork = computed(() => ['drilling', 'flushing'].includes(this.job()?.serviceType ?? ''));
  protected readonly timeline = computed(() => [...(this.job()?.history ?? [])].reverse());

  /* ---------- small forms (reset when the job record changes) ---------- */

  protected readonly stagePick = linkedSignal<JobStage>(() => this.job()?.stage ?? 'inquiry');
  protected readonly schedDate = linkedSignal(() => this.job()?.scheduledDate ?? today());
  protected readonly schedTech = linkedSignal(() => this.job()?.technicianId ?? '');
  protected readonly pinLat = linkedSignal<number | null>(() => this.job()?.lat ?? null);
  protected readonly pinLng = linkedSignal<number | null>(() => this.job()?.lng ?? null);
  protected readonly editingPin = signal(false);
  protected readonly locating = signal(false);
  protected readonly note = signal('');

  protected readonly editingLog = signal(false);
  protected layers: LayerRow[] = [];

  protected readonly editingWater = signal(false);
  protected water: WaterRow = { date: today(), tds: null, ph: null, hardness: null, remarks: '' };

  constructor() {
    addIcons({
      add,
      callOutline,
      checkmark,
      closeCircleOutline,
      createOutline,
      documentTextOutline,
      flaskOutline,
      layersOutline,
      locateOutline,
      locationOutline,
      logoWhatsapp,
      navigateOutline,
      openOutline,
      receiptOutline,
      trashOutline,
      ...SERVICE_ICONS,
    });
  }

  /* ---------- stage ---------- */

  /** Technicians move a job between Scheduled, In progress and Completed, until the office bills it. */
  protected canSet(stage: JobStage): boolean {
    if (this.office()) return true;
    const field: readonly JobStage[] = ['scheduled', 'in_progress', 'completed'];
    const now = this.job()?.stage;
    return field.includes(stage) && now !== 'invoiced' && now !== 'paid';
  }

  protected async stepTo(stage: JobStage): Promise<void> {
    const j = this.job();
    if (!j || stage === j.stage) return;
    const ok = await this.ui.confirm({
      header: `Move to ${JOB_STAGE[stage]}?`,
      message: `${j.jobNo} is now ${JOB_STAGE[j.stage]}. The change is written to the timeline.`,
      okText: 'Move',
    });
    if (ok) this.setStage(stage);
  }

  protected updateStage(): void {
    this.setStage(this.stagePick());
  }

  private setStage(stage: JobStage): void {
    const j = this.job();
    if (!j || stage === j.stage) return;
    this.svc.setStage(j, stage);
    void this.ui.toast(`Moved to ${JOB_STAGE[stage]}`);
  }

  /* ---------- schedule & assign ---------- */

  protected saveSchedule(): void {
    const j = this.job();
    if (!j) return;
    if (!this.schedDate()) {
      void this.ui.toast('Pick a visit date', 'danger');
      return;
    }
    const next = this.svc.schedule(j, this.schedDate(), this.schedTech() || undefined);
    // schedule() keeps the current technician when none is passed; "Not assigned" clears it.
    if (!this.schedTech() && next.technicianId) this.svc.assign(next, undefined);
    void this.ui.toast(`Scheduled for ${this.schedDate()}`);
  }

  /* ---------- GPS ---------- */

  protected async pinHere(): Promise<void> {
    const j = this.job();
    if (!j) return;
    this.locating.set(true);
    try {
      const p = await currentPosition();
      this.svc.setPin(j, { lat: round5(p.lat), lng: round5(p.lng) });
      await this.ui.toast(`Site pinned (accurate to about ${Math.round(p.accuracy)} m)`);
    } catch (e) {
      await this.ui.toast((e as Error).message, 'danger');
    } finally {
      this.locating.set(false);
    }
  }

  protected async checkIn(): Promise<void> {
    const j = this.job();
    if (!j) return;
    this.locating.set(true);
    try {
      const p = await currentPosition();
      const r = this.svc.checkIn(j, { lat: round5(p.lat), lng: round5(p.lng), accuracy: p.accuracy });
      const where =
        r.distanceKm === undefined
          ? 'Checked in — site pinned here'
          : r.distanceKm < 0.3
            ? 'Checked in at the site'
            : `Checked in ${r.distanceKm.toFixed(1)} km from the site pin`;
      await this.ui.toast(where);
    } catch (e) {
      await this.ui.toast((e as Error).message, 'danger');
    } finally {
      this.locating.set(false);
    }
  }

  protected savePin(): void {
    const j = this.job();
    if (!j) return;
    const lat = num(this.pinLat());
    const lng = num(this.pinLng());
    if (lat === undefined && lng === undefined) {
      this.svc.setPin(j, null);
      this.editingPin.set(false);
      void this.ui.toast('Pin removed', 'medium');
      return;
    }
    if (lat === undefined || lng === undefined || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      void this.ui.toast('Enter a valid latitude and longitude', 'danger');
      return;
    }
    this.svc.setPin(j, { lat: round5(lat), lng: round5(lng) });
    this.editingPin.set(false);
    void this.ui.toast('Pin saved');
  }

  /* ---------- drilling log ---------- */

  protected startLog(): void {
    const j = this.job();
    if (!j) return;
    this.layers = j.drilling.map((l) => ({
      fromFt: l.fromFt,
      toFt: l.toFt,
      formation: l.formation,
      casing: l.casing ?? '',
      yieldGph: l.yieldGph ?? null,
    }));
    if (!this.layers.length) this.addBand();
    this.editingLog.set(true);
  }

  protected addBand(): void {
    const last = this.layers.at(-1);
    this.layers.push({
      fromFt: last ? Number(last.toFt) || 0 : 0,
      toFt: null,
      formation: '',
      casing: '',
      yieldGph: null,
    });
  }

  protected removeBand(i: number): void {
    this.layers.splice(i, 1);
  }

  protected formationsFor(current: string): string[] {
    return current && !FORMATIONS.includes(current) ? [current, ...FORMATIONS] : FORMATIONS;
  }

  protected saveLog(): void {
    const j = this.job();
    if (!j) return;
    const bad = this.layers.find((l) => num(l.toFt) !== undefined && Number(l.toFt) <= Number(l.fromFt || 0));
    if (bad) {
      void this.ui.toast(`Band from ${bad.fromFt} ft: "to" must be deeper than "from"`, 'danger');
      return;
    }
    this.svc.saveDrilling(
      j,
      this.layers.map((l): DrillingLayer => ({
        fromFt: Number(l.fromFt) || 0,
        toFt: Number(l.toFt) || 0,
        formation: l.formation,
        casing: l.casing || undefined,
        yieldGph: num(l.yieldGph),
      })),
    );
    this.editingLog.set(false);
    void this.ui.toast('Drilling log saved');
  }

  /* ---------- water test ---------- */

  protected startWater(): void {
    const t = this.job()?.waterTest;
    this.water = {
      date: t?.date ?? today(),
      tds: t?.tds ?? null,
      ph: t?.ph ?? null,
      hardness: t?.hardness ?? null,
      remarks: t?.remarks ?? '',
    };
    this.editingWater.set(true);
  }

  protected saveWater(): void {
    const j = this.job();
    if (!j) return;
    const w = this.water;
    const test: WaterTest = {
      date: w.date || today(),
      tds: num(w.tds),
      ph: num(w.ph),
      hardness: num(w.hardness),
      remarks: w.remarks.trim() || undefined,
    };
    const empty = test.tds === undefined && test.ph === undefined && test.hardness === undefined && !test.remarks;
    this.svc.saveWaterTest(j, empty ? undefined : test);
    this.editingWater.set(false);
    void this.ui.toast(empty ? 'Water test cleared' : 'Water test saved');
  }

  protected tdsReading(v: number): Reading {
    return v <= 500
      ? { tone: 'success', text: 'Acceptable' }
      : v <= 2000
        ? { tone: 'warning', text: 'Permissible' }
        : { tone: 'danger', text: 'Above limit' };
  }

  protected phReading(v: number): Reading {
    return v >= 6.5 && v <= 8.5
      ? { tone: 'success', text: 'Within 6.5–8.5' }
      : { tone: 'danger', text: 'Out of range' };
  }

  protected hardnessReading(v: number): Reading {
    return v <= 200
      ? { tone: 'success', text: 'Acceptable' }
      : v <= 600
        ? { tone: 'warning', text: 'Permissible' }
        : { tone: 'danger', text: 'Above limit' };
  }

  /* ---------- notes, sharing, delete ---------- */

  protected addNote(): void {
    const j = this.job();
    if (!j || !this.note().trim()) return;
    this.svc.addNote(j, this.note());
    this.note.set('');
  }

  protected whatsapp(): void {
    const j = this.job();
    if (!j) return;
    const c = this.db.settings().company;
    const tech = this.technician();
    const lines = [
      `*${c.name}*`,
      `Job ${j.jobNo} · ${SERVICE_TYPE[j.serviceType]}`,
      `Status: ${JOB_STAGE[j.stage]}`,
      j.scheduledDate ? `Visit on: ${j.scheduledDate}${tech ? ` (${tech.name})` : ''}` : '',
      tech?.phone ? `Technician: ${tech.phone}` : '',
      `Call us: ${c.phone}`,
    ];
    window.open(whatsappUrl(this.customer()?.phone, lines.filter(Boolean).join('\n')), '_blank', 'noopener');
  }

  protected async remove(): Promise<void> {
    const j = this.job();
    if (!j) return;
    const ok = await this.ui.confirm({
      header: `Delete ${j.jobNo}?`,
      message: 'Its quotations are deleted too. This cannot be undone.',
      okText: 'Delete job',
      destructive: true,
    });
    if (!ok) return;
    if (!this.svc.remove(j)) {
      await this.ui.toast('This job has an invoice, so it is kept for your books. Delete the invoice first.', 'danger');
      return;
    }
    await this.ui.toast(`${j.jobNo} deleted`, 'medium');
    await this.router.navigateByUrl('/jobs', { replaceUrl: true });
  }
}

function round5(v: number): number {
  return Math.round(v * 1e5) / 1e5;
}
