import {
  arrowDownCircleOutline,
  buildOutline,
  constructOutline,
  ellipsisHorizontalCircleOutline,
  gitMergeOutline,
  shieldCheckmarkOutline,
  syncOutline,
  waterOutline,
} from 'ionicons/icons';

import { type Job, JOB_STAGES, type JobStage } from '../../core/models';
import { stageIndex } from '../../core/services/job.service';

/** Icons behind SERVICE_ICON (shared/labels), for addIcons() on pages that render them. */
export const SERVICE_ICONS = {
  arrowDownCircleOutline,
  waterOutline,
  constructOutline,
  buildOutline,
  syncOutline,
  gitMergeOutline,
  shieldCheckmarkOutline,
  ellipsisHorizontalCircleOutline,
};

/** The stage after this one, or undefined at Paid. */
export const nextStage = (s: JobStage): JobStage | undefined => JOB_STAGES[stageIndex(s) + 1];

/** The day a job "happened", for period filters: finished, else booked, else created. */
export const jobDate = (j: Job): string => j.completedOn ?? j.scheduledDate ?? j.createdAt.slice(0, 10);

/** wa.me link; 10-digit Indian numbers get the 91 country code. Empty phone opens the contact picker. */
export function whatsappUrl(phone: string | undefined, text: string): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  const to = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

export const telUrl = (phone: string | undefined): string => `tel:${(phone ?? '').replace(/[^\d+]/g, '')}`;

/** "2 Dec, 10:30 am" */
export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** "just now", "5 min ago", "3 h ago", "4 d ago" */
export function ago(iso: string, now = Date.now()): string {
  const mins = Math.round((now - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
