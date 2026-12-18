import { describe, expect, it } from 'vitest';
import { ConflictCandidate, conflictingSessionIds } from './schedule-conflicts.utils';

function session(
  id: number,
  start: string,
  end: string,
  extra: Partial<ConflictCandidate> = {}
): ConflictCandidate {
  return {
    id,
    startsAt: `2026-12-19T${start}:00`,
    endsAt: `2026-12-19T${end}:00`,
    instructorId: 3,
    instructorName: 'Sara Ali',
    status: 'Scheduled',
    ...extra,
  };
}

const ids = (list: ConflictCandidate[]): number[] => [...conflictingSessionIds(list)].sort();

describe('conflictingSessionIds', () => {
  it('finds an instructor booked twice at once', () => {
    expect(ids([session(1, '10:00', '11:30'), session(2, '11:00', '12:00')])).toEqual([1, 2]);
  });

  it('lets one class end as the next begins', () => {
    expect(ids([session(1, '10:00', '11:00'), session(2, '11:00', '12:00')])).toEqual([]);
  });

  it('leaves two instructors at the same hour alone', () => {
    expect(
      ids([
        session(1, '10:00', '11:00'),
        session(2, '10:00', '11:00', { instructorId: 4, instructorName: 'Omar Hassan' }),
      ])
    ).toEqual([]);
  });

  it('does not count a cancelled class', () => {
    expect(
      ids([session(1, '10:00', '11:00'), session(2, '10:30', '11:30', { status: 'Cancelled' })])
    ).toEqual([]);
  });

  it('does not count unassigned classes against each other', () => {
    const unassigned = { instructorId: 0, instructorName: 'Unassigned' };
    expect(
      ids([session(1, '10:00', '11:00', unassigned), session(2, '10:00', '11:00', unassigned)])
    ).toEqual([]);
  });

  it('matches by name when the id is missing', () => {
    expect(
      ids([
        session(1, '10:00', '11:00', { instructorId: 0, instructorName: 'sara ali ' }),
        session(2, '10:30', '11:30', { instructorId: 0 }),
      ])
    ).toEqual([1, 2]);
  });

  it('finds a short class inside a long one, after another short one', () => {
    expect(
      ids([
        session(1, '09:00', '13:00'),
        session(2, '09:30', '10:00'),
        session(3, '11:00', '11:30'),
        session(4, '14:00', '15:00'),
      ])
    ).toEqual([1, 2, 3]);
  });

  it('takes a class with no end to last an hour', () => {
    const noEnd = { endsAt: null, durationMinutes: 0 };
    expect(ids([session(1, '10:00', '', noEnd), session(2, '10:59', '12:00')])).toEqual([1, 2]);
    expect(ids([session(1, '10:00', '', noEnd), session(2, '11:00', '12:00')])).toEqual([]);
  });
});
