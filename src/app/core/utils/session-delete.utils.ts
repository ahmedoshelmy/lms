/**
 * What the server did when it was asked to delete a class.
 *
 * It does not always delete. A class whose register has been taken is kept and
 * called off instead, because the marks are the only record of who was in a
 * room on a day. The two answers look different on the wire: a real delete
 * comes back empty (204), a class that was kept comes back with the sentence
 * explaining why (200). The page has to tell them apart, or it hides a class
 * the server still holds, and whoever deleted it tries again -- which is how a
 * cancelled recap sat on the timetable beside the real one on 14 December.
 */
export type DeleteOutcome = 'deleted' | 'cancelled';

export function deleteOutcome(response: { message?: string } | void | null): DeleteOutcome {
  const message = response && typeof response === 'object' ? response.message : null;
  return typeof message === 'string' && message.trim().length > 0 ? 'cancelled' : 'deleted';
}

/**
 * Said to whoever pressed Delete when the class was kept. Theirs is not a
 * failure to repeat, so it says what is now true and what to do about it.
 */
export const KEPT_AND_CANCELLED =
  'This class has a register, so it was called off rather than removed. ' +
  'The marks are kept and it stays on the timetable, marked off.';
