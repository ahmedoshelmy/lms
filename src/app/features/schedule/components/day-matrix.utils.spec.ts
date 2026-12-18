import { describe, expect, it } from 'vitest';
import { Role } from '../../../core/interfaces/Role';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { DAY_MATRIX_HOURS, instructorsOnShow, sessionsOnDay } from './day-matrix.utils';

const at = (day: number, hour: number, instructorId = 3) =>
  ({
    id: day * 100 + hour,
    startsAt: new Date(2026, 11, day, hour).toISOString(),
    instructorId,
    instructorName: `Teacher ${instructorId}`,
  }) as ScheduleSession;

describe('day matrix helpers', () => {
  it('lists the hours from 08:00 to 20:00', () => {
    expect(DAY_MATRIX_HOURS[0]).toEqual({ label: '08:00', hour: 8 });
    expect(DAY_MATRIX_HOURS.at(-1)).toEqual({ label: '20:00', hour: 20 });
    expect(DAY_MATRIX_HOURS).toHaveLength(13);
  });

  it('keeps the classes of the local day only', () => {
    const list = [at(17, 23), at(18, 0), at(18, 23), at(19, 0)];
    expect(sessionsOnDay(list, new Date(2026, 11, 18, 12)).map((s) => s.id)).toEqual([1800, 1823]);
  });

  it('shows the instructors passed in, else whoever is teaching', () => {
    const passed = [
      { id: 0, name: 'All', role: Role.Instructor },
      { id: 5, name: 'Mona', role: Role.Instructor },
    ];
    expect(instructorsOnShow(passed, []).map((u) => u.id)).toEqual([5]);
    expect(instructorsOnShow([], [at(18, 9, 3), at(18, 10, 3), at(18, 11, 4)])).toEqual([
      { id: 3, name: 'Teacher 3', email: '', role: Role.Instructor },
      { id: 4, name: 'Teacher 4', email: '', role: Role.Instructor },
    ]);
  });
});
