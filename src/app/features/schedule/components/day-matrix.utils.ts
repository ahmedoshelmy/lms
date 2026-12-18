import { Role } from '../../../core/interfaces/Role';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { User } from '../../../core/interfaces/User';
import { displayDate } from '../../../core/utils/date.utils';

/** What the two one-day grids (classes, and who is free) have in common. */

export interface TimeSlot {
  label: string; // e.g., "08:00"
  hour: number; // 8
}

/** The rows of a one-day grid: 08:00 to 20:00. */
export const DAY_MATRIX_HOURS: readonly TimeSlot[] = Array.from({ length: 13 }, (_, i) => ({
  label: `${(8 + i).toString().padStart(2, '0')}:00`,
  hour: 8 + i,
}));

/** "Friday, Dec 18, 2026", for the grid's heading. */
export function dayLabel(date: Date): string {
  return displayDate(date, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** The classes starting on the local day `date` falls in. */
export function sessionsOnDay(sessions: readonly ScheduleSession[], date: Date): ScheduleSession[] {
  const target = new Date(date);
  return sessions.filter((s) => {
    const d = new Date(s.startsAt);
    return (
      d.getFullYear() === target.getFullYear() &&
      d.getMonth() === target.getMonth() &&
      d.getDate() === target.getDate()
    );
  });
}

/**
 * The grid's columns: the instructors passed in (without the "All" entry), or,
 * when none were, everybody teaching one of the classes.
 */
export function instructorsOnShow(
  instructors: readonly User[],
  sessions: readonly ScheduleSession[]
): User[] {
  const listed = instructors.filter((i) => i.id !== 0);
  if (listed.length > 0) return listed;

  const map = new Map<number, User>();
  for (const s of sessions) {
    if (s.instructorId && !map.has(s.instructorId)) {
      map.set(s.instructorId, {
        id: s.instructorId,
        name: s.instructorName || `Instructor ${s.instructorId}`,
        email: s.instructorEmail || '',
        role: Role.Instructor,
      });
    }
  }
  return Array.from(map.values());
}
