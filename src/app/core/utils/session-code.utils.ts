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

function resolveLevelStr(s: SessionCodeSource): string {
  let levelNum: number | string | null | undefined = s.level;
  if (!levelNum) {
    const match = (s.courseTitle || s.groupName || s.topic || '').match(/L(\d+)|Level\s*(\d+)/i);
    if (match) levelNum = parseInt(match[1] || match[2], 10);
  }
  return `L${levelNum || 1}`;
}

/** Returns the full session code (e.g. "PY-L2-S3"). */
export function getSessionCode(s: SessionCodeSource | null | undefined): string {
  if (!s) return 'S1';
  const topicCode = resolveTopicCode(s);
  const levelStr = resolveLevelStr(s);
  const sessionNum = s.currentSessionNumber || s.sessionNumber || s.orderIndex || 1;
  return `${topicCode}-${levelStr}-S${sessionNum}`;
}

/**
 * Returns just the topic-level code (e.g. "PY-L2") without the redundant
 * session-number suffix. Use this alongside a separate "N/total" counter
 * to avoid displaying the session number twice.
 */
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
