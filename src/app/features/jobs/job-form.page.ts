import { ChangeDetectionStrategy, Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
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
import { locateOutline, personAddOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import type { ID, Job, JobPriority, ServiceType } from '../../core/models';
import { type JobDraft, JobService, stageIndex } from '../../core/services/job.service';
import { UiService } from '../../core/services/ui.service';
import { currentPosition, round2 } from '../../core/utils';
import { EMPLOYEE_ROLE, entries, JOB_PRIORITY, SERVICE_TYPE } from '../../shared/labels';
import { InrPipe } from '../../shared/pipes/inr.pipe';

const NEW_CUSTOMER = '__new__';
/** Work that needs a rig on site. */
const RIG_WORK: ServiceType[] = ['drilling', 'flushing'];

interface FormModel {
  customerId: ID;
  newCustomerName: string;
  newCustomerPhone: string;
  serviceType: ServiceType;
  priority: JobPriority;
  place: string;
  address: string;
  description: string;
  scheduledDate: string;
  technicianId: ID;
  vehicleId: ID;
  estimate: number | null;
  lat: number | null;
  lng: number | null;
  notes: string;
}

const round5 = (v: number) => Math.round(v * 1e5) / 1e5;

@Component({
  selector: 'app-job-form-page',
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
    IonIcon,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonSegment,
    IonSegmentButton,
    IonTextarea,
    InrPipe,
  ],
  templateUrl: './job-form.page.html',
  styles: `
    .new-customer {
      display: grid;
      grid-template-columns: auto 1fr 1fr;
      gap: 10px;
      align-items: center;
      padding: 12px;
      border-radius: 12px;
      background: var(--bt-tint-primary);
    }
    .new-customer > ion-icon {
      font-size: 22px;
      color: var(--ion-color-primary);
    }
    .pin-row {
      display: grid;
      grid-template-columns: 1fr 1fr auto;
      gap: 10px;
      align-items: end;
    }
    @media (max-width: 639px) {
      .new-customer,
      .pin-row {
        grid-template-columns: 1fr;
      }
      .new-customer > ion-icon {
        display: none;
      }
    }
  `,
})
export class JobFormPage implements OnInit {
  /** Route `:id/edit`. */
  readonly id = input<string>();
  /** Query `?customerId=` to start a job for a known customer. */
  readonly customerId = input<string>();

  private readonly db = inject(DbService);
  private readonly jobs = inject(JobService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly NEW_CUSTOMER = NEW_CUSTOMER;
  protected readonly serviceTypes = entries(SERVICE_TYPE);
  protected readonly priorities = entries(JOB_PRIORITY);
  protected readonly roleLabel = EMPLOYEE_ROLE;
  protected readonly technicians = this.jobs.technicians;
  protected readonly activeCount = this.jobs.activeByTechnician;
  protected readonly customers = computed(() =>
    this.db.parties
      .all()
      .filter((p) => p.kind === 'customer')
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
  protected readonly rigs = computed(() => this.db.vehicles.all().filter((v) => v.kind === 'rig'));

  protected readonly editing = signal<Job | undefined>(undefined);
  protected readonly locating = signal(false);
  protected m!: FormModel;

  constructor() {
    addIcons({ locateOutline, personAddOutline });
  }

  ngOnInit(): void {
    const job = this.db.jobs.get(this.id());
    this.editing.set(job);
    if (job) {
      this.m = {
        customerId: job.customerId,
        newCustomerName: '',
        newCustomerPhone: '',
        serviceType: job.serviceType,
        priority: job.priority,
        place: job.place,
        address: job.address ?? '',
        description: job.description ?? '',
        scheduledDate: job.scheduledDate ?? '',
        technicianId: job.technicianId ?? '',
        vehicleId: job.vehicleId ?? '',
        estimate: job.estimate || null,
        lat: job.lat ?? null,
        lng: job.lng ?? null,
        notes: job.notes ?? '',
      };
      return;
    }
    const customer = this.db.parties.get(this.customerId());
    this.m = {
      customerId: customer?.id ?? '',
      newCustomerName: '',
      newCustomerPhone: '',
      serviceType: 'drilling',
      priority: 'normal',
      place: customer?.place ?? '',
      address: '',
      description: '',
      scheduledDate: '',
      technicianId: '',
      vehicleId: '',
      estimate: null,
      lat: null,
      lng: null,
      notes: '',
    };
  }

  protected needsRig(): boolean {
    return RIG_WORK.includes(this.m.serviceType);
  }

  protected onCustomer(id: ID): void {
    this.m.customerId = id;
    const p = this.db.parties.get(id);
    if (p?.place && !this.m.place.trim()) this.m.place = p.place;
  }

  protected async locate(): Promise<void> {
    this.locating.set(true);
    try {
      const p = await currentPosition();
      this.m.lat = round5(p.lat);
      this.m.lng = round5(p.lng);
      await this.ui.toast(`Site pinned (accurate to about ${Math.round(p.accuracy)} m)`);
    } catch (e) {
      await this.ui.toast((e as Error).message, 'danger');
    } finally {
      // Reading this signal in the template re-renders the new lat/lng.
      this.locating.set(false);
    }
  }

  protected async save(): Promise<void> {
    const m = this.m;
    let customerId = m.customerId;

    if (customerId === NEW_CUSTOMER) {
      if (!m.newCustomerName.trim()) return this.ui.toast('Enter the new customer’s name', 'danger');
      customerId = this.db.parties.add({
        name: m.newCustomerName.trim(),
        phone: m.newCustomerPhone.trim(),
        kind: 'customer',
        place: m.place.trim(),
        openingBalance: 0,
      }).id;
      m.customerId = customerId;
    }
    if (!customerId) return this.ui.toast('Choose a customer', 'danger');
    if (!m.place.trim()) return this.ui.toast('Enter the village or place of the site', 'danger');

    const lat = m.lat === null || String(m.lat) === '' ? NaN : Number(m.lat);
    const lng = m.lng === null || String(m.lng) === '' ? NaN : Number(m.lng);
    const pinned = Number.isFinite(lat) && Number.isFinite(lng);
    if (pinned && (Math.abs(lat) > 90 || Math.abs(lng) > 180)) {
      return this.ui.toast('That pin is not a valid latitude / longitude', 'danger');
    }
    if (Number.isFinite(lat) !== Number.isFinite(lng)) {
      return this.ui.toast('Enter both latitude and longitude, or neither', 'danger');
    }

    const draft: JobDraft = {
      customerId,
      serviceType: m.serviceType,
      priority: m.priority,
      place: m.place.trim(),
      address: m.address.trim() || undefined,
      description: m.description.trim() || undefined,
      scheduledDate: m.scheduledDate || undefined,
      technicianId: m.technicianId || undefined,
      vehicleId: this.needsRig() ? m.vehicleId || undefined : undefined,
      estimate: round2(Number(m.estimate) || 0),
      lat: pinned ? round5(lat) : undefined,
      lng: pinned ? round5(lng) : undefined,
      notes: m.notes.trim() || undefined,
    };

    let job = this.jobs.save(draft, this.editing()?.id);
    if (job.scheduledDate && stageIndex(job.stage) < stageIndex('scheduled')) {
      job = this.jobs.schedule(job, job.scheduledDate, job.technicianId);
    }
    await this.ui.toast(this.editing() ? `${job.jobNo} updated` : `${job.jobNo} created`);
    await this.router.navigate(['/jobs', job.id], { replaceUrl: true });
  }
}
