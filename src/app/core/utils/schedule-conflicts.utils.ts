import { isCancelledStatus } from './session-slots.utils';

/** What the conflict check reads from a session. */
export interface ConflictCandidate {
  id: number;
  status?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  durationMinutes?: number | null;
  instructorId?: number | null;
  instructorName?: string | null;
}

/** A class without a recorded end is taken to last an hour here, as it always was. */
const DEFAULT_MINUTES = 60;

function time(iso: string | null | undefined): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return isNaN(t) ? 0 : t;
}

/**
 * Whose diary a session is in: the instructor's id, or, for a session that
 * came without one, the name. Nobody's for an unassigned session.
 */
function instructorKey(session: ConflictCandidate): string | null {
  const name = (session.instructorName ?? '').trim().toLowerCase();
  if (!name || name === 'unassigned') return null;
  return session.instructorId ? `id:${session.instructorId}` : `name:${name}`;
}

/**
 * The sessions that double-book an instructor: two sessions of the same
 * instructor whose times overlap (touching end to start is not an overlap).
 * Cancelled sessions book nobody.
 *
 * Grouped by instructor, sorted by start and swept, so a busy month is not
 * every session compared with every other.
 */
export function conflictingSessionIds(sessions: readonly ConflictCandidate[]): Set<number> {
  const byInstructor = new Map<string, { id: number; start: number; end: number }[]>();
  for (const s of sessions) {
    if (isCancelledStatus(s.status)) continue;
    const key = instructorKey(s);
    const start = time(s.startsAt);
    if (!key || !start) continue;
    const recordedEnd = time(s.endsAt);
    const end =
      recordedEnd > 0 ? recordedEnd : start + (s.durationMinutes || DEFAULT_MINUTES) * 60_000;
    const diary = byInstructor.get(key) ?? [];
    diary.push({ id: s.id, start, end });
    byInstructor.set(key, diary);
  }

  const conflicts = new Set<number>();
  for (const diary of byInstructor.values()) {
    diary.sort((a, b) => a.start - b.start);
    // The sessions already started that have not yet ended.
    let running: typeof diary = [];
    for (const session of diary) {
      running = running.filter((r) => r.end > session.start);
      for (const r of running) {
        if (r.start < session.end) {
          conflicts.add(r.id);
          conflicts.add(session.id);
        }
      }
      running.push(session);
    }
  }
  return conflicts;
}
