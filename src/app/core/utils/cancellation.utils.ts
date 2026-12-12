/**
 * What a cancelled class has to say for itself.
 *
 * The cause and the written reason answer different questions and are kept
 * apart on the server for that reason: the cause says whose doing it was and
 * can be counted, the words say what happened that day and cannot. So they are
 * shown side by side rather than run together.
 *
 * A holiday is its own reason and is stored with the word "Holiday" as its
 * text, which read straight out would say "Holiday — Holiday".
 */
export interface CancellationNote {
  /** Whose doing it was, as a person reads it. Null when nobody recorded one. */
  cause: string | null;

  /** What happened, in whoever's words. Null when the cause says it all. */
  reason: string | null;
}

const CAUSES: Record<string, string> = {
  Instructor: 'Instructor',
  Parents: 'Family',
  Holiday: 'Holiday',
};

/**
 * The note to show against a cancelled class, or null when it was cancelled
 * before anybody was asked why — the older classes, from before cancelling
 * asked.
 */
export function cancellationNote(
  cause?: string | null,
  reason?: string | null
): CancellationNote | null {
  const label = cause ? (CAUSES[cause] ?? cause) : null;
  const text = reason?.trim() || null;

  const detail = text && label && text.toLowerCase() === label.toLowerCase() ? null : text;

  return label || detail ? { cause: label, reason: detail } : null;
}

function readsCancelled(status?: string | null): boolean {
  return (status ?? '').toLowerCase().includes('cancel');
}

/**
 * Whether a class is off only because its group is on hold, rather than having
 * been called off on its own.
 *
 * Putting a group on hold cancels every class it still has booked, which is
 * deliberate -- a group that is not teaching should not look as though it is.
 * The side effect is that a paused group lays a cancelled class on every week
 * for months, and a term of pauses reads as a term of cancellations.
 *
 * So the two are told apart and shown differently. The class is still
 * cancelled: this changes what it is called, never what it is. Any reason
 * recorded against it stays on show, because a class can be both on a paused
 * group and off for a holiday, and the holiday is the part worth reading.
 *
 * Archived is left out on purpose. An archived group is retired, not paused,
 * and "on hold" would promise it was coming back.
 */
export function isOnHold(status?: string | null, groupStatus?: string | null): boolean {
  return readsCancelled(status) && (groupStatus ?? '').toLowerCase() === 'stopped';
}

/**
 * Whether an edit would call off a class that is running.
 *
 * Only the cancel flow may do that, because only it asks why and whether to
 * move the rest of the course back. The edit forms used to let a status of
 * "Cancelled" be saved like any other change, which filed the cancellation
 * with no cause and no reason.
 */
export function isNewCancellation(original?: string | null, edited?: string | null): boolean {
  return readsCancelled(edited) && !readsCancelled(original);
}
