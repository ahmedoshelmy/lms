/** What the codes are read from: a class, or anything shaped like one. */
export interface SessionCodeSource {
  topic?: string | null;
  courseTitle?: string | null;
  groupName?: string | null;
  level?: number | string | null;
  sessionNumber?: number | null;
  currentSessionNumber?: number | null;
  orderIndex?: number | null;
  totalSessions?: number | null;
  type?: string | null;
  groupCourseId?: number | null;
}

function resolveTopicCode(s: SessionCodeSource): string {
  const topicText = (s.topic || s.courseTitle || s.groupName || '').trim();

  if (/mobile|app dev/i.test(topicText)) return 'MA';
  if (/python/i.test(topicText)) return 'PY';
  if (/arduino/i.test(topicText)) return 'AR';
  if (/wedo|robotics/i.test(topicText)) return 'WE';
  if (/\bai\b|machine learning|artificial/i.test(topicText)) return 'AI';
  if (/programming|basics/i.test(topicText)) return 'PB';

  const words = topicText.split(/[\s-_]+/).filter((w: string) => w.length > 0);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return 'CS';
}

/** The level a class belongs to, or null when nothing says. */
function resolveLevel(s: SessionCodeSource): number | string | null {
  if (s.level) return s.level;
  const match = (s.courseTitle || s.groupName || s.topic || '').match(/L(\d+)|Level\s*(\d+)/i);
  return match ? parseInt(match[1] || match[2], 10) || null : null;
}

function resolveLevelStr(s: SessionCodeSource): string {
  return `L${resolveLevel(s) || 1}`;
}

/** What a class outside any group's course is called: it has no level or number. */
const STANDALONE_LABELS: Record<string, string> = {
  TrialSession: 'Trial class',
  MakeupSession: 'Make-up class',
  RecapSession: 'Recap class',
};

/**
 * Names a class in words, e.g. "Level 2 · Session 3", or with the course's
 * length, "Level 2 · Session 3 of 12".
 *
 * The number is this class's own. It is never the group's progress pointer
 * (`currentSessionNumber`), which is the same on every class of the group and
 * goes one past the end once the level is finished.
 */
export function getSessionLabel(
  s: SessionCodeSource | null | undefined,
  options: { withTotal?: boolean } = {}
): string {
  if (!s) return 'Class';
  if (!s.groupCourseId && s.type && STANDALONE_LABELS[s.type]) return STANDALONE_LABELS[s.type];

  const level = resolveLevel(s);
  const number = s.sessionNumber
    ? options.withTotal
      ? getSessionSequenceLabel({ sessionNumber: s.sessionNumber, totalSessions: s.totalSessions })
      : `Session ${s.sessionNumber}`
    : '';
  return [level ? `Level ${level}` : '', number].filter(Boolean).join(' · ') || 'Class';
}

/** The topic and level as a short code (e.g. "PY-L2"), for certificate serials. */
export function getSessionBaseCode(s: SessionCodeSource | null | undefined): string {
  if (!s) return 'CS';
  return `${resolveTopicCode(s)}-${resolveLevelStr(s)}`;
}

export function getSessionDisplayTopic(s: SessionCodeSource | null | undefined): string {
  if (!s) return 'Class Session';
  const topic = (s.topic || '').trim();
  const isGeneric = !topic || /^Session\s*\d*$/i.test(topic) || /regular session/i.test(topic);
  if (isGeneric) {
    return s.courseTitle || s.groupName || 'Class Session';
  }
  return topic;
}

/**
 * A session's place in its group's course, e.g. "4/12" for the fourth of
 * twelve.
 *
 * Reads `sessionNumber` — the number of *this* session in the curriculum.
 *
 * `currentSessionNumber` is deliberately only a fallback: the API projects it
 * from GroupCourse.CurrentSessionNumber, which is the group's overall progress
 * pointer and is therefore the same value on every session of that group
 * course. Preferring it would stamp one identical badge across a whole week of
 * that group's cards.
 *
 * Returns an empty string when neither is known, so a standalone trial or
 * makeup session that belongs to no curriculum renders nothing rather than "0".
 */
export function getSessionSequence(s: SessionCodeSource | null | undefined): string {
  const current = s?.sessionNumber || s?.currentSessionNumber || 0;
  if (!current) return '';
  return s?.totalSessions ? `${current}/${s?.totalSessions}` : `${current}`;
}

/** Long form of the sequence, for tooltips and screen readers. */
export function getSessionSequenceLabel(s: SessionCodeSource | null | undefined): string {
  const current = s?.sessionNumber || s?.currentSessionNumber || 0;
  if (!current) return '';
  return s?.totalSessions ? `Session ${current} of ${s?.totalSessions}` : `Session ${current}`;
}
