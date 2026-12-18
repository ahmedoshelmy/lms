import { SessionStatus } from '../enums/SessionStatus';
import { ScheduleSession, UpdateSessionPayload } from '../interfaces/ScheduleSession';
import { ConfirmOptions } from '../services/confirm.service';
import { fromIsoDate, toIsoDate, displayDate } from './date.utils';
import { isCancelledStatus } from './session-slots.utils';
import { isSameSchoolWeek } from './week.utils';

/**
 * What the class edit forms work on: the session page's and the schedule
 * panel's. Both fill it from the class, and both turn it back into times.
 */
export interface SessionForm {
  instructorId: number;
  status: string;
  /** yyyy-mm-dd, local; absent when the class has no start. */
  date?: string;
  /** HH:mm, local; absent when the class has no start. */
  startTime?: string;
  /** HH:mm, local; absent when the class has neither start nor end. */
  endTime?: string;
}

/** The number the server stores for a status as the pages spell it. */
export function sessionStatusToApiEnum(status: string | null | undefined): SessionStatus {
  const norm = (status || '').toLowerCase();
  if (norm.includes('cancel')) return SessionStatus.Cancelled;
  if (norm.includes('completed')) return SessionStatus.Completed;
  return SessionStatus.Scheduled;
}

function clockTime(d: Date): string {
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
}

/**
 * The edit form filled from a class. A class with no end is taken to last its
 * duration, or an hour.
 */
export function sessionToForm(s: ScheduleSession): SessionForm {
  const form: SessionForm = { instructorId: s.instructorId ?? 0, status: s.status ?? 'Scheduled' };
  if (s.startsAt) {
    const start = new Date(s.startsAt);
    form.date = toIsoDate(start);
    form.startTime = clockTime(start);
  }
  if (s.endsAt) {
    form.endTime = clockTime(new Date(s.endsAt));
  } else if (s.startsAt) {
    form.endTime = clockTime(
      new Date(new Date(s.startsAt).getTime() + (s.durationMinutes || 60) * 60 * 1000)
    );
  }
  return form;
}

/**
 * Whether an edit moves the class into a later school week. That is asked
 * about first: it is a cancellation and a shift of the rest, not a move.
 */
export function movesToLaterWeek(s: ScheduleSession, date: string): boolean {
  if (!date || !s.startsAt) return false;
  const original = new Date(s.startsAt);
  const moved = fromIsoDate(date) ?? new Date(date);
  return !isSameSchoolWeek(original, moved) && moved > original;
}

export interface SessionTimes {
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
}

/**
 * The class's start, end and length after an edit of its date and times, read
 * in local time. Anything left blank keeps the class's own; an end at or
 * before the start keeps its length.
 */
export function buildSessionTimes(
  s: ScheduleSession,
  date: string,
  startTime: string,
  endTime: string
): SessionTimes {
  const times: SessionTimes = {
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    durationMinutes: s.durationMinutes,
  };
  if (!date || !startTime) return times;

  const [sHours, sMins] = startTime.split(':').map(Number);
  const start = fromIsoDate(date) ?? new Date(date);
  start.setHours(sHours || 0, sMins || 0, 0, 0);
  times.startsAt = start.toISOString();

  if (endTime) {
    const [eHours, eMins] = endTime.split(':').map(Number);
    const end = fromIsoDate(date) ?? new Date(date);
    end.setHours(eHours || 0, eMins || 0, 0, 0);
    times.endsAt = end.toISOString();

    const minutes = Math.round((end.getTime() - start.getTime()) / (60 * 1000));
    if (minutes > 0) times.durationMinutes = minutes;
  }
  return times;
}

/** The update sent for an edit: the class's own topic and room, the form's rest. */
export function sessionUpdatePayload(
  s: ScheduleSession,
  times: SessionTimes,
  instructorId: number,
  status: string
): UpdateSessionPayload {
  return {
    topic: s.topic || '',
    instructorId: instructorId || s.instructorId || 0,
    startsAt: times.startsAt,
    endsAt: times.endsAt,
    location: s.location || '',
    status: sessionStatusToApiEnum(status),
  };
}

/**
 * Putting a cancelled class back on sends its status and nothing else: the
 * class goes ahead as it stood. Scheduled, not Completed -- taking the register
 * is what completes a class, and the server only does that for one that is
 * Scheduled.
 */
export function restorePayload(s: ScheduleSession): UpdateSessionPayload {
  return {
    topic: s.topic || '',
    instructorId: s.instructorId || 0,
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    location: s.location || '',
    status: SessionStatus.Scheduled,
  };
}

/** The question asked before a cancelled class is put back on. */
export const RESTORE_QUESTION: ConfirmOptions = {
  header: 'Put this class back on?',
  message:
    'It goes back to scheduled, the register opens, and everyone on it is told ' +
    'it is going ahead after all. If cancelling it also moved the later classes ' +
    'back by one class, they stay moved.',
  acceptLabel: 'Put it back on',
  rejectLabel: 'Leave it cancelled',
};

/**
 * What is said once a class is cancelled. A shift moves each later class to
 * the next one's slot, which is a week only for a group that meets weekly.
 */
export function cancelledMessage(shiftedTheRest: boolean | undefined): string {
  return shiftedTheRest
    ? 'Class cancelled, and the later classes moved back by one class.'
    : 'Class cancelled.';
}

/**
 * The status box's cancel toggle: cancels, or undoes a cancellation back to
 * how the class stood (Scheduled, for a class that was already cancelled).
 */
export function toggledCancelStatus(editStatus: string, original: string | undefined): string {
  if (!isCancelledStatus(editStatus)) return 'Cancelled';
  const stood = original ?? 'Scheduled';
  return isCancelledStatus(stood) ? 'Scheduled' : stood;
}

/** Names the class in the cancellation dialog, so nobody cancels the wrong one. */
export function cancelLabel(s: ScheduleSession | null | undefined): string {
  if (!s) return 'This class';
  const when = s.startsAt
    ? displayDate(s.startsAt, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
    : '';
  return `${s.groupName ?? 'This class'} on ${when}`.trim();
}
