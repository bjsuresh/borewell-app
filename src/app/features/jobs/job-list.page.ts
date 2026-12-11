import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonSearchbar,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  alertCircleOutline,
  calendarOutline,
  downloadOutline,
  funnelOutline,
  hammerOutline,
  locationOutline,
  personOutline,
  receiptOutline,
} from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import { type Job, JOB_STAGES, type JobPriority, type JobStage, type ServiceType } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { boreDepth, boreYield, JobService, PIPELINE_STAGES } from '../../core/services/job.service';
import { UiService } from '../../core/services/ui.service';
import { downloadCsv, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { StatCardComponent } from '../../shared/components/stat-card.component';
import {
  entries,
  JOB_PRIORITY,
  JOB_PRIORITY_TONE,
  JOB_STAGE,
  JOB_STAGE_COLOR,
  JOB_STAGE_TONE,
  SERVICE_ICON,
  SERVICE_TYPE,
} from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { InrPipe } from '../../shared/pipes/inr.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

import { nextStage, SERVICE_ICONS } from './jobs.ui';

type View = 'board' | 'list';

/** Paid jobs pile up; the board shows only the latest few. */
const PAID_ON_BOARD = 8;

@Component({
  selector: 'app-job-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    IonSearchbar,
    IonSelect,
    IonSelectOption,
    StatCardComponent,
    EmptyStateComponent,
    InrPipe,
    DayPipe,
    LookupPipe,
  ],
  templateUrl: './job-list.page.html',
  styles: `
    .filters ion-select {
      flex-basis: 170px;
      width: 170px;
    }
    .row-title,
    .row-sub {
      display: block;
    }
    .row-title .tag {
      margin-left: 6px;
      vertical-align: 1px;
    }
    .view-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .more-link {
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      padding: 8px;
      border: 0;
      background: none;
      color: var(--ion-color-primary);
      cursor: pointer;
    }
  `,
})
export class JobListPage {
  /** Query params: `?stage=paid&view=list`. */
  readonly stage = input<string>();
  readonly view = input<string>();

  private readonly db = inject(DbService);
  protected readonly svc = inject(JobService);
  protected readonly office = inject(AuthService).isOffice;
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly stages = JOB_STAGES;
  protected readonly stageLabel = JOB_STAGE;
  protected readonly stageTone = JOB_STAGE_TONE;
  protected readonly stageColor = JOB_STAGE_COLOR;
  protected readonly priorityLabel = JOB_PRIORITY;
  protected readonly priorityTone = JOB_PRIORITY_TONE;
  protected readonly serviceLabel = SERVICE_TYPE;
  protected readonly serviceIcon = SERVICE_ICON;
  protected readonly serviceTypes = entries(SERVICE_TYPE);
  protected readonly priorities = entries(JOB_PRIORITY);
  protected readonly nextStage = nextStage;

  /** A technician has a handful of jobs in two or three stages, which reads better as a list. */
  protected readonly viewMode = linkedSignal<View>(() =>
    (this.view() !== 'board' && !this.office()) ||
    this.view() === 'list' ||
    (this.view() !== 'board' && this.isStage(this.stage()))
      ? 'list'
      : 'board',
  );
  protected readonly stageFilter = linkedSignal<JobStage | 'all'>(() =>
    this.isStage(this.stage()) ? (this.stage() as JobStage) : 'all',
  );
  protected readonly query = signal('');
  protected readonly type = signal<ServiceType | 'all'>('all');
  protected readonly technicianId = signal<string>('all');
  protected readonly priority = signal<JobPriority | 'all'>('all');

  protected readonly kpi = computed(() => {
    const jobs = this.db.jobs.all();
    const t = today();
    return {
      pipeline: jobs.filter((j) => PIPELINE_STAGES.includes(j.stage)).length,
      today: jobs.filter((j) => j.scheduledDate === t && ['scheduled', 'in_progress'].includes(j.stage)).length,
      inProgress: jobs.filter((j) => j.stage === 'in_progress').length,
      unassigned: jobs.filter((j) => ['approved', 'scheduled', 'in_progress'].includes(j.stage) && !j.technicianId)
        .length,
    };
  });

  /** Jobs matching search and the select filters (stage chips apply to the list only). */
  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const type = this.type();
    const tech = this.technicianId();
    const prio = this.priority();
    const parties = this.db.parties.byId();
    return this.svc.jobs().filter((j) => {
      if (type !== 'all' && j.serviceType !== type) return false;
      if (tech !== 'all' && (tech === 'none' ? !!j.technicianId : j.technicianId !== tech)) return false;
      if (prio !== 'all' && j.priority !== prio) return false;
      if (!q) return true;
      return [j.jobNo, parties.get(j.customerId)?.name, j.place, j.description].join(' ').toLowerCase().includes(q);
    });
  });

  protected readonly columns = computed(() => {
    const rows = this.filtered();
    return JOB_STAGES.map((stage) => {
      const jobs = rows.filter((j) => j.stage === stage);
      const shown = stage === 'paid' ? jobs.slice(0, PAID_ON_BOARD) : jobs;
      return { stage, jobs: shown, total: jobs.length, more: jobs.length - shown.length };
    });
  });

  protected readonly listRows = computed(() => {
    const st = this.stageFilter();
    return st === 'all' ? this.filtered() : this.filtered().filter((j) => j.stage === st);
  });

  protected readonly filtersOn = computed(
    () => !!this.query().trim() || this.type() !== 'all' || this.technicianId() !== 'all' || this.priority() !== 'all',
  );

  constructor() {
    addIcons({
      add,
      alertCircleOutline,
      calendarOutline,
      downloadOutline,
      funnelOutline,
      hammerOutline,
      locationOutline,
      personOutline,
      receiptOutline,
      ...SERVICE_ICONS,
    });
  }

  protected setView(v: View): void {
    this.viewMode.set(v);
  }

  protected showAllPaid(): void {
    this.stageFilter.set('paid');
    this.viewMode.set('list');
  }

  protected clearFilters(): void {
    this.query.set('');
    this.type.set('all');
    this.technicianId.set('all');
    this.priority.set('all');
  }

  /** Card button: move to the next stage without opening the job. */
  protected async advance(ev: Event, job: Job): Promise<void> {
    ev.preventDefault();
    ev.stopPropagation();
    const next = nextStage(job.stage);
    if (!next) return;
    this.svc.setStage(job, next);
    await this.ui.toast(`${job.jobNo} moved to ${JOB_STAGE[next]}`);
  }

  protected raiseInvoice(ev: Event, job: Job): void {
    ev.preventDefault();
    ev.stopPropagation();
    void this.router.navigate(['/billing/invoices/new'], { queryParams: { jobId: job.id } });
  }

  protected exportCsv(): void {
    const rows = this.viewMode() === 'list' ? this.listRows() : this.filtered();
    if (!rows.length) {
      void this.ui.toast('No jobs to export', 'medium');
      return;
    }
    const parties = this.db.parties.byId();
    const staff = this.db.employees.byId();
    downloadCsv(
      `jobs-${today()}`,
      [
        'Job no',
        'Created',
        'Customer',
        'Phone',
        'Place',
        'Service',
        'Stage',
        'Priority',
        'Scheduled',
        'Technician',
        'Depth ft',
        'Yield GPH',
        'Value',
      ],
      rows.map((j) => {
        const p = parties.get(j.customerId);
        return [
          j.jobNo,
          j.createdAt.slice(0, 10),
          p?.name,
          p?.phone,
          j.place,
          SERVICE_TYPE[j.serviceType],
          JOB_STAGE[j.stage],
          JOB_PRIORITY[j.priority],
          j.scheduledDate,
          j.technicianId ? staff.get(j.technicianId)?.name : '',
          j.drilling.length ? boreDepth(j) : '',
          j.drilling.length ? boreYield(j) : '',
          this.svc.value(j),
        ];
      }),
    );
  }

  private isStage(s: string | undefined): boolean {
    return !!s && (JOB_STAGES as readonly string[]).includes(s);
  }
}
