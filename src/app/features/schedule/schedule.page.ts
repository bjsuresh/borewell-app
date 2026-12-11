import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonMenuButton,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, calendarOutline, chevronBack, chevronForward, timeOutline } from 'ionicons/icons';

import { DbService } from '../../core/data/db.service';
import { type ID, type ISODate, type Job, JOB_STAGES, type JobPriority } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { JobService, PIPELINE_STAGES, stageIndex } from '../../core/services/job.service';
import { UiService } from '../../core/services/ui.service';
import { daysInMonth, monthLabel, parseISODate, toISODate, today } from '../../core/utils';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import {
  JOB_PRIORITY,
  JOB_PRIORITY_TONE,
  JOB_STAGE,
  JOB_STAGE_COLOR,
  JOB_STAGE_TONE,
  SERVICE_TYPE,
} from '../../shared/labels';
import { DayPipe } from '../../shared/pipes/day.pipe';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

interface DayCell {
  key: string;
  blank: boolean;
  date?: ISODate;
  day?: number;
  count?: number;
  /** One colour per stage present that day, at most three. */
  dots?: string[];
  label?: string;
}

const PRIORITY_RANK: Record<JobPriority, number> = { urgent: 0, high: 1, normal: 2 };

@Component({
  selector: 'app-schedule-page',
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
    IonInput,
    IonSelect,
    IonSelectOption,
    EmptyStateComponent,
    DayPipe,
    LookupPipe,
  ],
  templateUrl: './schedule.page.html',
  styles: `
    .month-nav {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .month-nav h2 {
      margin: 0 auto 0 0;
      font-size: 18px;
      font-weight: 750;
    }
    .chip-row {
      margin-top: 12px;
    }
    .day-job {
      display: grid;
      gap: 8px;
      padding: 14px 16px;
      border-top: 1px solid var(--bt-border);
    }
    .day-job-top {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .day-job-top a {
      font-weight: 700;
      color: inherit;
    }
    .day-job-sub {
      font-size: 13px;
      color: var(--bt-text-3);
    }
    .day-job-controls {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 160px;
      gap: 8px;
    }
    .crew {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 0 16px 12px;
    }
    .wait-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 16px;
      border-top: 1px solid var(--bt-border);
    }
    .wait-row .row-main {
      flex: 1;
      min-width: 0;
    }
    .wait-row a {
      font-weight: 650;
      color: inherit;
    }
    .row-sub {
      display: block;
      font-size: 12.5px;
      color: var(--bt-text-3);
    }
    @media (max-width: 479px) {
      .day-job-controls {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class SchedulePage {
  private readonly db = inject(DbService);
  protected readonly svc = inject(JobService);
  protected readonly office = inject(AuthService).isOffice;
  private readonly ui = inject(UiService);

  protected readonly weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  protected readonly serviceType = SERVICE_TYPE;
  protected readonly stageLabel = JOB_STAGE;
  protected readonly stageTone = JOB_STAGE_TONE;
  protected readonly priorityLabel = JOB_PRIORITY;
  protected readonly priorityTone = JOB_PRIORITY_TONE;

  protected readonly legend = JOB_STAGES.map((s) => ({ stage: s, label: JOB_STAGE[s], color: JOB_STAGE_COLOR[s] }));

  protected readonly todayIso = today();
  /** YYYY-MM shown in the calendar. */
  protected readonly month = signal(this.todayIso.slice(0, 7));
  protected readonly selected = signal<ISODate>(this.todayIso);
  /** 'all', 'none' (unassigned) or an employee id. */
  protected readonly tech = signal<string>('all');

  protected readonly monthTitle = computed(() => monthLabel(this.month(), 'long'));
  protected readonly selectedTitle = computed(() =>
    parseISODate(this.selected()).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }),
  );

  /** Staff who have at least one scheduled job, for the filter chips. */
  protected readonly techChips = computed(() => {
    const used = new Set(this.svc.jobs().map((j) => j.technicianId));
    return this.svc.technicians().filter((t) => used.has(t.id));
  });

  private readonly visibleJobs = computed(() => {
    const t = this.tech();
    return this.svc
      .jobs()
      .filter((j) => j.scheduledDate && (t === 'all' || (t === 'none' ? !j.technicianId : j.technicianId === t)));
  });

  private readonly byDate = computed(() => {
    const m = new Map<ISODate, Job[]>();
    for (const j of this.visibleJobs()) {
      const list = m.get(j.scheduledDate!);
      if (list) list.push(j);
      else m.set(j.scheduledDate!, [j]);
    }
    return m;
  });

  protected readonly cells = computed<DayCell[]>(() => {
    const month = this.month();
    const [y, m] = month.split('-').map(Number);
    const lead = new Date(y, m - 1, 1).getDay();
    const out: DayCell[] = [];
    for (let i = 0; i < lead; i++) out.push({ key: `b${i}`, blank: true });
    for (let d = 1; d <= daysInMonth(month); d++) {
      const date = toISODate(new Date(y, m - 1, d));
      const jobs = this.byDate().get(date) ?? [];
      const stages = JOB_STAGES.filter((s) => jobs.some((j) => j.stage === s));
      const longDay = parseISODate(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
      out.push({
        key: date,
        blank: false,
        date,
        day: d,
        count: jobs.length,
        dots: stages.slice(0, 3).map((s) => JOB_STAGE_COLOR[s]),
        label: `${longDay}, ${jobs.length ? jobs.length + (jobs.length === 1 ? ' job' : ' jobs') : 'no jobs'}`,
      });
    }
    return out;
  });

  /** Jobs on the selected day, urgent first. */
  protected readonly dayJobs = computed(() =>
    [...(this.byDate().get(this.selected()) ?? [])].sort(
      (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.jobNo.localeCompare(b.jobNo),
    ),
  );

  /** How many of the day's jobs each person carries. */
  protected readonly crewLoad = computed(() => {
    const m = new Map<ID | '', number>();
    for (const j of this.byDate().get(this.selected()) ?? []) {
      const k = j.technicianId ?? '';
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m].map(([id, count]) => ({
      id,
      name: id ? (this.db.employees.get(id)?.name ?? 'Unknown') : 'Unassigned',
      count,
    }));
  });

  /** Early-stage jobs with no date yet, approved ones first. */
  protected readonly waiting = computed(() =>
    this.svc
      .jobs()
      .filter((j) => !j.scheduledDate && PIPELINE_STAGES.includes(j.stage))
      .sort((a, b) => stageIndex(b.stage) - stageIndex(a.stage) || a.createdAt.localeCompare(b.createdAt)),
  );

  constructor() {
    addIcons({ add, chevronBack, chevronForward, calendarOutline, timeOutline });
  }

  protected shiftMonth(delta: number): void {
    const [y, m] = this.month().split('-').map(Number);
    const first = toISODate(new Date(y, m - 1 + delta, 1));
    this.month.set(first.slice(0, 7));
    this.selected.set(first.slice(0, 7) === this.todayIso.slice(0, 7) ? this.todayIso : first);
  }

  protected goToday(): void {
    this.month.set(this.todayIso.slice(0, 7));
    this.selected.set(this.todayIso);
  }

  protected select(date: ISODate | undefined): void {
    if (date) this.selected.set(date);
  }

  protected async assign(job: Job, technicianId: string | null | undefined): Promise<void> {
    const id = technicianId || undefined;
    if (id === job.technicianId) return;
    this.svc.assign(job, id);
    await this.ui.toast(
      id ? `${job.jobNo} assigned to ${this.db.employees.get(id)?.name ?? 'technician'}` : `${job.jobNo} unassigned`,
    );
  }

  protected async move(job: Job, date: string | null | undefined): Promise<void> {
    if (!date || date === job.scheduledDate) return;
    this.svc.schedule(job, date);
    await this.ui.toast(
      `${job.jobNo} moved to ${parseISODate(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`,
    );
  }

  protected async scheduleOnSelected(job: Job): Promise<void> {
    this.svc.schedule(job, this.selected());
    await this.ui.toast(`${job.jobNo} scheduled for ${this.selectedTitle()}`);
  }
}
