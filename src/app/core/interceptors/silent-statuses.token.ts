import { HttpContext, HttpContextToken } from '@angular/common/http';

/**
 * Status codes a request handles itself, and does not want reported to the user.
 *
 * The error interceptor shouts about every failure, which is right for the
 * unexpected ones. Some are expected: asking for the syllabus of a trial session
 * is a 404 by design, because a trial belongs to no curriculum. Toasting that
 * tells the user something is broken when nothing is.
 *
 * Only the listed codes are silenced, so a 500 from the same endpoint still
 * surfaces.
 */
export const SILENT_STATUSES = new HttpContextToken<number[]>(() => []);

/**
 * A request made in the background, which nobody is waiting on: the bell's
 * poll, the outstanding-work count, taking a device off on sign-out. Its
 * caller already copes with failure by keeping what it had, so the error
 * interceptor says nothing about it at all -- not even a 500 or a dropped
 * connection, which on a poll would toast every few minutes while the person
 * is doing something else.
 */
export const SILENT_REQUEST = new HttpContextToken<boolean>(() => false);

/** The context for a background request; see SILENT_REQUEST. */
export function silentRequest(): HttpContext {
  return new HttpContext().set(SILENT_REQUEST, true);
}
