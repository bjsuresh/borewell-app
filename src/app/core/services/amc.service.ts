import { computed, inject, Injectable } from '@angular/core';

import { DbService } from '../data/db.service';
import type { AmcContract, ID, ISODate, Invoice, Job, NewEntity } from '../models';
import {
  addDays,
  amcDaysLeft,
  amcStatus,
  type AmcStatus,
  firstVisit,
  formatINR,
  renewalDates,
  today,
  withVisit,
} from '../utils';

import { BillingService, type InvoiceDraft } from './billing.service';
import { JobService } from './job.service';

/** What the form submits; the service fills the number and the visit log. */
export type AmcDraft = Omit<NewEntity<AmcContract>, 'contractNo' | 'visits' | 'cancelled' | 'nextVisit'> & {
  nextVisit?: ISODate;
};

/** Visits due within this many days show up as "due soon". */
export const AMC_VISIT_WINDOW = 7;

/**
 * Annual maintenance contracts: next-visit dates, the 30-day expiry warning,
 * visit jobs on the board, renewals and the invoice for the contract value.
 */
@Injectable({ providedIn: 'root' })
export class AmcService {
  private readonly db = inject(DbService);
  private readonly jobs = inject(JobService);
  private readonly billing = inject(BillingService);

  readonly contracts = computed(() =>
    [...this.db.amc.all()].sort(
      (a, b) => a.endDate.localeCompare(b.endDate) || a.contractNo.localeCompare(b.contractNo),
    ),
  );

  readonly running = computed(() => this.contracts().filter((c) => ['active', 'expiring'].includes(amcStatus(c))));
  readonly expiring = computed(() => this.contracts().filter((c) => amcStatus(c) === 'expiring'));

  /** Running contracts with a visit due within the window (or overdue). */
  readonly visitsDue = computed(() => {
    const until = addDays(today(), AMC_VISIT_WINDOW);
    return this.running()
      .filter((c) => c.nextVisit && c.nextVisit <= until)
      .sort((a, b) => a.nextVisit!.localeCompare(b.nextVisit!));
  });

  status(c: AmcContract): AmcStatus {
    return amcStatus(c);
  }

  daysLeft(c: AmcContract): number {
    return amcDaysLeft(c);
  }

  /** The open visit job already on the board for this contract, if any. */
  openVisitJob(c: AmcContract): Job | undefined {
    return this.db.jobs.all().find((j) => j.amcId === c.id && !['completed', 'invoiced', 'paid'].includes(j.stage));
  }

  save(draft: AmcDraft, id?: ID): AmcContract {
    const existing = this.db.amc.get(id);
    const nextVisit =
      draft.nextVisit || (existing ? existing.nextVisit : firstVisit(draft.startDate, draft.frequency, draft.endDate));
    if (existing) return this.db.amc.update(existing.id, { ...draft, nextVisit });
    return this.db.amc.add({
      ...draft,
      nextVisit,
      contractNo: this.db.nextDocNo('amc', draft.startDate),
      visits: [],
      cancelled: false,
    });
  }

  /** Visit done without a job (e.g. logged after the fact). */
  markVisited(c: AmcContract, date: ISODate = today(), note?: string): AmcContract {
    return this.db.amc.update(c.id, withVisit(c, date, undefined, note));
  }

  /** Puts the next visit on the jobs board as an AMC visit; reuses an open one. */
  scheduleVisit(c: AmcContract, technicianId?: ID): Job {
    const open = this.openVisitJob(c);
    if (open) return open;
    const job = this.jobs.save({
      customerId: c.customerId,
      serviceType: 'amc_visit',
      priority: 'normal',
      place: c.place,
      description: `AMC ${c.contractNo} service visit — ${c.coverage}`,
      estimate: 0,
      amcId: c.id,
      technicianId,
    });
    return this.jobs.schedule(job, c.nextVisit ?? today(), technicianId);
  }

  cancel(c: AmcContract): AmcContract {
    return this.db.amc.update(c.id, { cancelled: true });
  }

  /** New contract for the next period with the same terms. */
  renew(c: AmcContract, amount = c.amount): AmcContract {
    const { startDate, endDate } = renewalDates(c);
    return this.save({
      customerId: c.customerId,
      place: c.place,
      coverage: c.coverage,
      startDate,
      endDate,
      frequency: c.frequency,
      amount,
      renewedFromId: c.id,
      notes: c.notes,
    });
  }

  renewal(c: AmcContract): AmcContract | undefined {
    return this.db.amc.all().find((x) => x.renewedFromId === c.id);
  }

  invoiceDraft(c: AmcContract): InvoiceDraft {
    const s = this.db.settings();
    return {
      ...this.billing.blankInvoice(c.customerId),
      amcId: c.id,
      lines: [
        {
          description: `Annual maintenance contract ${c.contractNo} (${c.startDate} to ${c.endDate}) — ${c.coverage}`,
          qty: 1,
          rate: c.amount,
          gstRate: s.defaultGstRate,
        },
      ],
    };
  }

  invoices(c: AmcContract): Invoice[] {
    return this.db.invoices.all().filter((i) => i.amcId === c.id);
  }

  /** WhatsApp text: renewal reminder or visit reminder. */
  reminderText(c: AmcContract): string {
    const company = this.db.settings().company;
    const customer = this.db.parties.get(c.customerId);
    const left = this.daysLeft(c);
    const lines = [`*${company.name}*`, `Dear ${customer?.name ?? 'customer'},`];
    if (left <= 30) {
      lines.push(
        left >= 0
          ? `Your maintenance contract ${c.contractNo} (${c.coverage}) ends on ${c.endDate} — ${left} days left.`
          : `Your maintenance contract ${c.contractNo} (${c.coverage}) ended on ${c.endDate}.`,
        `Renew from ${renewalDates(c).startDate} to ${renewalDates(c).endDate} for ${formatINR(c.amount)} to keep regular service visits.`,
      );
    } else if (c.nextVisit) {
      lines.push(`Your next service visit under contract ${c.contractNo} is due on ${c.nextVisit}.`);
    }
    lines.push(`Call us: ${company.phone}`);
    return lines.join('\n');
  }
}
