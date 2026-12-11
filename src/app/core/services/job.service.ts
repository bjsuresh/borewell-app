import { computed, inject, Injectable } from '@angular/core';

import { DbService } from '../data/db.service';
import {
  type DrillingLayer,
  type ID,
  type ISODate,
  type Job,
  type JobEvent,
  JOB_STAGES,
  type JobStage,
  type NewEntity,
  type WaterTest,
} from '../models';
import { distanceKm, hasPin, type LatLng, today, withVisit } from '../utils';

import { AuthService } from './auth.service';

/** What the job form submits; the service fills the number, stage and timeline. */
export type JobDraft = Omit<NewEntity<Job>, 'jobNo' | 'stage' | 'history' | 'drilling'> & { stage?: JobStage };

/** Waiting on the customer or the office. */
export const PIPELINE_STAGES: readonly JobStage[] = ['inquiry', 'quotation', 'approved'];
/** On the crew's plate. */
export const ACTIVE_STAGES: readonly JobStage[] = ['scheduled', 'in_progress'];
/** Work done; money still to follow for completed and invoiced. */
export const DONE_STAGES: readonly JobStage[] = ['completed', 'invoiced', 'paid'];

export const stageIndex = (s: JobStage): number => JOB_STAGES.indexOf(s);
export const isDone = (j: Job): boolean => stageIndex(j.stage) >= stageIndex('completed');

/** Total depth: the bottom of the deepest band. */
export const boreDepth = (j: Pick<Job, 'drilling'>): number => j.drilling.reduce((m, l) => Math.max(m, l.toFt || 0), 0);

/** Water from every band adds up. */
export const boreYield = (j: Pick<Job, 'drilling'>): number => j.drilling.reduce((s, l) => s + (l.yieldGph || 0), 0);

/**
 * Jobs and their life cycle: inquiry → quotation → approved → scheduled →
 * in progress → completed → invoiced → paid. Every change is written to the
 * job's timeline. Automatic moves (from quotes, invoices, payments, check-ins)
 * only ever go forward; the owner can still set any stage by hand.
 */
@Injectable({ providedIn: 'root' })
export class JobService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);

  /** Newest first. */
  readonly jobs = computed(() =>
    [...this.db.jobs.all()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.jobNo.localeCompare(a.jobNo)),
  );

  readonly countByStage = computed(() => {
    const m = new Map<JobStage, number>(JOB_STAGES.map((s) => [s, 0]));
    for (const j of this.db.jobs.all()) m.set(j.stage, (m.get(j.stage) ?? 0) + 1);
    return m;
  });

  /** Scheduled for a day and not yet done. */
  jobsOn(date: ISODate): Job[] {
    return this.jobs().filter((j) => j.scheduledDate === date);
  }

  /** Open jobs (scheduled or in progress) per technician. */
  readonly activeByTechnician = computed(() => {
    const m = new Map<ID, number>();
    for (const j of this.db.jobs.all()) {
      if (j.technicianId && ACTIVE_STAGES.includes(j.stage)) m.set(j.technicianId, (m.get(j.technicianId) ?? 0) + 1);
    }
    return m;
  });

  /** Active staff who can be sent on a job, technicians first. */
  readonly technicians = computed(() =>
    this.db.employees
      .all()
      .filter((e) => e.active)
      .sort(
        (a, b) => Number(b.role === 'technician') - Number(a.role === 'technician') || a.name.localeCompare(b.name),
      ),
  );

  /** What the job is worth: its invoice, else its accepted quote, else the estimate. */
  value(job: Job): number {
    const inv = this.db.invoices.all().filter((i) => i.jobId === job.id);
    if (inv.length) return inv.reduce((s, i) => s + i.total, 0);
    const q = this.db.quotations.all().find((x) => x.jobId === job.id && x.status === 'accepted');
    return q ? q.total : job.estimate;
  }

  save(draft: JobDraft, id?: ID): Job {
    const existing = this.db.jobs.get(id);
    if (!existing) {
      const created = this.db.jobs.add({
        ...draft,
        stage: draft.stage ?? 'inquiry',
        jobNo: this.db.nextDocNo('job'),
        drilling: [],
        history: [this.event('created', 'Job created')],
      });
      if (created.technicianId)
        this.push(created, this.event('assigned', `Assigned to ${this.staffName(created.technicianId)}`));
      return this.db.jobs.get(created.id)!;
    }

    const events: JobEvent[] = [];
    if (draft.technicianId !== existing.technicianId) {
      events.push(
        this.event(
          'assigned',
          draft.technicianId ? `Assigned to ${this.staffName(draft.technicianId)}` : 'Technician removed',
        ),
      );
    }
    if (draft.scheduledDate !== existing.scheduledDate && draft.scheduledDate) {
      events.push(this.event('scheduled', `Scheduled for ${draft.scheduledDate}`));
    }
    const { stage: _ignored, ...rest } = draft;
    return this.db.jobs.update(existing.id, { ...rest, history: [...existing.history, ...events] });
  }

  /** Set any stage by hand (forward or back). */
  setStage(job: Job, stage: JobStage, note?: string): Job {
    if (stage === job.stage) return job;
    const patch: Partial<Job> = {
      stage,
      history: [...job.history, { ...this.event('stage', note || `Moved to ${stageText(stage)}`), stage }],
    };
    if (stageIndex(stage) >= stageIndex('completed') && !job.completedOn) patch.completedOn = today();
    if (stageIndex(stage) < stageIndex('completed')) patch.completedOn = undefined;
    const next = this.db.jobs.update(job.id, patch);
    if (stage === 'completed') this.logAmcVisit(next);
    return next;
  }

  /** Move forward only; does nothing if the job is already at or past `stage`. */
  advanceTo(jobId: ID | undefined, stage: JobStage, note?: string): void {
    const job = this.db.jobs.get(jobId);
    if (job && stageIndex(stage) > stageIndex(job.stage)) this.setStage(job, stage, note);
  }

  /** Put a job on the calendar (and a technician on it). Early jobs move to Scheduled. */
  schedule(job: Job, date: ISODate, technicianId?: ID): Job {
    const next = this.save(
      { ...this.draftOf(job), scheduledDate: date, technicianId: technicianId ?? job.technicianId },
      job.id,
    );
    if (stageIndex(next.stage) < stageIndex('scheduled')) return this.setStage(next, 'scheduled');
    return next;
  }

  assign(job: Job, technicianId: ID | undefined): Job {
    return this.save({ ...this.draftOf(job), technicianId }, job.id);
  }

  /**
   * GPS check-in on site. Records where the phone was and how far that is from the
   * site pin; pins the site if it had none. A scheduled job moves to In progress.
   */
  checkIn(job: Job, at: LatLng & { accuracy?: number }): { job: Job; distanceKm?: number } {
    const away = hasPin(job) ? distanceKm(job, at) : undefined;
    const text =
      away === undefined
        ? 'Checked in on site (site pinned here)'
        : away < 0.3
          ? 'Checked in at the site pin'
          : `Checked in ${away.toFixed(1)} km from the site pin`;
    const patch: Partial<Job> = {
      history: [...job.history, { ...this.event('checkin', text), lat: at.lat, lng: at.lng }],
    };
    if (!hasPin(job)) {
      patch.lat = at.lat;
      patch.lng = at.lng;
    }
    let next = this.db.jobs.update(job.id, patch);
    if (stageIndex(next.stage) < stageIndex('in_progress')) next = this.setStage(next, 'in_progress');
    return { job: next, distanceKm: away };
  }

  setPin(job: Job, pin: LatLng | null): Job {
    return this.db.jobs.update(job.id, { lat: pin?.lat, lng: pin?.lng });
  }

  saveDrilling(job: Job, layers: DrillingLayer[]): Job {
    const clean = layers
      .map((l) => ({
        fromFt: Number(l.fromFt) || 0,
        toFt: Number(l.toFt) || 0,
        formation: (l.formation ?? '').trim(),
        casing: l.casing?.trim() || undefined,
        yieldGph: Number(l.yieldGph) || undefined,
      }))
      .filter((l) => l.toFt > l.fromFt || l.formation)
      .sort((a, b) => a.fromFt - b.fromFt);
    return this.db.jobs.update(job.id, { drilling: clean });
  }

  saveWaterTest(job: Job, test: WaterTest | undefined): Job {
    return this.db.jobs.update(job.id, { waterTest: test });
  }

  addNote(job: Job, text: string): Job {
    const t = text.trim();
    return t ? this.db.jobs.update(job.id, { history: [...job.history, this.event('note', t)] }) : job;
  }

  linkBill(jobId: ID, billId: ID): void {
    const job = this.db.jobs.get(jobId);
    if (!job) return;
    this.db.jobs.update(job.id, { billId });
    this.advanceTo(job.id, 'invoiced', 'Point slip raised');
  }

  /** Jobs with an invoice are kept for the books; returns false and leaves them alone. */
  remove(job: Job): boolean {
    if (this.db.invoices.all().some((i) => i.jobId === job.id)) return false;
    this.db.quotations.removeWhere((q) => q.jobId === job.id);
    this.db.jobs.remove(job.id);
    return true;
  }

  /** The editable part of a job, for re-saving through `save()`. */
  draftOf(job: Job): JobDraft {
    const { id: _i, createdAt: _c, updatedAt: _u, jobNo: _n, history: _h, drilling: _d, ...rest } = job;
    return rest;
  }

  private logAmcVisit(job: Job): void {
    const c = this.db.amc.get(job.amcId);
    if (!c) return;
    const patch = withVisit(c, job.completedOn ?? today(), job.id, job.jobNo);
    if (Object.keys(patch).length) this.db.amc.update(c.id, patch);
  }

  private push(job: Job, e: JobEvent): void {
    this.db.jobs.update(job.id, { history: [...job.history, e] });
  }

  private event(kind: JobEvent['kind'], text: string): JobEvent {
    const by = this.auth.isCloud ? this.auth.user()?.name : undefined;
    return { at: new Date().toISOString(), kind, text, ...(by ? { by } : {}) };
  }

  private staffName(id: ID): string {
    return this.db.employees.get(id)?.name ?? 'a technician';
  }
}

/** Display names for stages (re-exported as JOB_STAGE in shared/labels). */
export const JOB_STAGE_TEXT: Record<JobStage, string> = {
  inquiry: 'Inquiry',
  quotation: 'Quotation',
  approved: 'Approved',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  invoiced: 'Invoiced',
  paid: 'Paid',
};

export const stageText = (s: JobStage): string => JOB_STAGE_TEXT[s];
