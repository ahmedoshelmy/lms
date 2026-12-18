import { describe, expect, it } from 'vitest';
import { SessionStatus } from '../enums/SessionStatus';
import { ScheduleSession } from '../interfaces/ScheduleSession';
import {
  buildSessionTimes,
  cancelLabel,
  cancelledMessage,
  movesToLaterWeek,
  RESTORE_QUESTION,
  restorePayload,
  sessionStatusToApiEnum,
  sessionToForm,
  sessionUpdatePayload,
  toggledCancelStatus,
} from './session-form.utils';

/** Tuesday 15 December 2026, 16:30 to 18:00 local time. */
function session(overrides: Partial<ScheduleSession> = {}): ScheduleSession {
  return {
    id: 7,
    courseTitle: 'Python L2',
    groupName: 'PY-099',
    topic: 'Loops',
    sessionNumber: 4,
    startsAt: new Date(2026, 11, 15, 16, 30).toISOString(),
    endsAt: new Date(2026, 11, 15, 18, 0).toISOString(),
    durationMinutes: 90,
    instructorId: 3,
    instructorName: 'Mona Adel',
    location: 'Room 2',
    status: 'Scheduled',
    orderIndex: 1,
    currentSessionNumber: 4,
    totalSessions: 12,
    type: 'Regular',
    ...overrides,
  };
}

describe('sessionStatusToApiEnum', () => {
  it('reads the status as the pages spell it', () => {
    expect(sessionStatusToApiEnum('Cancelled')).toBe(SessionStatus.Cancelled);
    expect(sessionStatusToApiEnum('completed')).toBe(SessionStatus.Completed);
    expect(sessionStatusToApiEnum('Scheduled')).toBe(SessionStatus.Scheduled);
    expect(sessionStatusToApiEnum(undefined)).toBe(SessionStatus.Scheduled);
  });
});

describe('sessionToForm', () => {
  it('fills the form in local time', () => {
    expect(sessionToForm(session())).toEqual({
      instructorId: 3,
      status: 'Scheduled',
      date: '2026-12-15',
      startTime: '16:30',
      endTime: '18:00',
    });
  });

  it('takes a class with no end to last its duration, or an hour', () => {
    expect(sessionToForm(session({ endsAt: '' })).endTime).toBe('18:00');
    expect(sessionToForm(session({ endsAt: '', durationMinutes: 0 })).endTime).toBe('17:30');
  });

  it('leaves the times out for a class with no start', () => {
    const form = sessionToForm(session({ startsAt: '', endsAt: '' }));
    expect(form.date).toBeUndefined();
    expect(form.startTime).toBeUndefined();
    expect(form.endTime).toBeUndefined();
  });
});

describe('buildSessionTimes', () => {
  it('moves the class to the new date and times, with its new length', () => {
    expect(buildSessionTimes(session(), '2026-12-17', '10:00', '11:00')).toEqual({
      startsAt: new Date(2026, 11, 17, 10, 0).toISOString(),
      endsAt: new Date(2026, 11, 17, 11, 0).toISOString(),
      durationMinutes: 60,
    });
  });

  it('keeps the length when the end is not after the start', () => {
    expect(buildSessionTimes(session(), '2026-12-17', '10:00', '09:00').durationMinutes).toBe(90);
  });

  it('keeps the class as it was when the date or start is blank', () => {
    const s = session();
    expect(buildSessionTimes(s, '', '10:00', '11:00')).toEqual({
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      durationMinutes: 90,
    });
  });
});

describe('sessionUpdatePayload', () => {
  it('sends the class topic and room with the form instructor and status', () => {
    const s = session();
    const times = buildSessionTimes(s, '2026-12-15', '16:30', '18:00');
    expect(sessionUpdatePayload(s, times, 0, 'Completed')).toEqual({
      topic: 'Loops',
      instructorId: 3,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      location: 'Room 2',
      status: SessionStatus.Completed,
    });
    expect(sessionUpdatePayload(s, times, 9, 'Scheduled').instructorId).toBe(9);
  });
});

describe('restorePayload', () => {
  it('puts the class back as it stood, scheduled', () => {
    expect(restorePayload(session({ status: 'Cancelled' }))).toMatchObject({
      instructorId: 3,
      status: SessionStatus.Scheduled,
    });
  });
});

describe('toggledCancelStatus', () => {
  it('cancels, and undoes back to how the class stood', () => {
    expect(toggledCancelStatus('Scheduled', 'Scheduled')).toBe('Cancelled');
    expect(toggledCancelStatus('Cancelled', 'Completed')).toBe('Completed');
    expect(toggledCancelStatus('Cancelled', 'Cancelled')).toBe('Scheduled');
    expect(toggledCancelStatus('Cancelled', undefined)).toBe('Scheduled');
  });
});

describe('movesToLaterWeek', () => {
  it('is true only for a date in a later school week', () => {
    const s = session();
    expect(movesToLaterWeek(s, '2026-12-17')).toBe(false);
    // The school week runs Saturday to Friday.
    expect(movesToLaterWeek(s, '2026-12-19')).toBe(true);
    expect(movesToLaterWeek(s, '2026-12-08')).toBe(false);
    expect(movesToLaterWeek(s, '')).toBe(false);
  });
});

describe('cancelLabel', () => {
  it('names the group and the day', () => {
    expect(cancelLabel(session())).toContain('PY-099 on');
    expect(cancelLabel(null)).toBe('This class');
  });
});

describe('cancelledMessage', () => {
  // A group that meets twice a week moves by half a week, so "a week" was wrong for it.
  it('says the later classes moved back by one class, not by a week', () => {
    expect(cancelledMessage(true)).toBe(
      'Class cancelled, and the later classes moved back by one class.'
    );
    expect(cancelledMessage(true)).not.toContain('week');
    expect(RESTORE_QUESTION.message).not.toContain('week');
  });

  it('says only that the class is cancelled when nothing moved', () => {
    expect(cancelledMessage(false)).toBe('Class cancelled.');
    expect(cancelledMessage(undefined)).toBe('Class cancelled.');
  });
});
