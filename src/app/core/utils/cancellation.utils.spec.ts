import { describe, it, expect } from 'vitest';
import { cancellationNote, isNewCancellation, isOnHold } from './cancellation.utils';

/**
 * A cancelled class carries two separate things — whose doing it was, and what
 * happened — and the detail views show both. The cases that matter are the
 * ones where showing both would read badly or say nothing.
 */
describe('cancellationNote', () => {
  it('keeps the cause and the words apart', () => {
    expect(cancellationNote('Instructor', 'Salma is travelling on Friday')).toEqual({
      cause: 'Instructor',
      reason: 'Salma is travelling on Friday',
    });
  });

  it('calls a cancellation by the parents a family one', () => {
    expect(cancellationNote('Parents', 'Away for the week')?.cause).toBe('Family');
  });

  it('does not say holiday twice', () => {
    // A holiday writes its own reason, so the stored text is the cause again.
    expect(cancellationNote('Holiday', 'Holiday')).toEqual({ cause: 'Holiday', reason: null });
  });

  it('keeps what somebody wrote about a holiday that is not just the word', () => {
    expect(cancellationNote('Holiday', 'Eid, school closed')?.reason).toBe('Eid, school closed');
  });

  it('shows the words alone when no cause was recorded', () => {
    expect(cancellationNote(null, 'Cancelled by admin')).toEqual({
      cause: null,
      reason: 'Cancelled by admin',
    });
  });

  it('shows the cause alone when nobody wrote anything', () => {
    expect(cancellationNote('Instructor', '   ')).toEqual({ cause: 'Instructor', reason: null });
  });

  it('has nothing to show for a class cancelled before anybody was asked why', () => {
    expect(cancellationNote(null, null)).toBeNull();
    expect(cancellationNote(undefined, undefined)).toBeNull();
  });

  it('passes through a cause it does not recognise rather than hiding it', () => {
    expect(cancellationNote('Weather', 'Storm')?.cause).toBe('Weather');
  });
});

describe('isNewCancellation', () => {
  it('is true only when a running class would become cancelled', () => {
    expect(isNewCancellation('Scheduled', 'Cancelled')).toBe(true);
    expect(isNewCancellation('Completed', 'Cancelled')).toBe(true);
  });

  it('is false for any other change', () => {
    expect(isNewCancellation('Scheduled', 'Completed')).toBe(false);
    expect(isNewCancellation('Cancelled', 'Cancelled')).toBe(false);
    expect(isNewCancellation('Cancelled', 'Scheduled')).toBe(false);
    expect(isNewCancellation(undefined, 'Scheduled')).toBe(false);
  });
});

describe('isOnHold', () => {
  it('is true for a cancelled class whose group is on hold', () => {
    expect(isOnHold('Cancelled', 'Stopped')).toBe(true);
  });

  it('is false for a class called off while its group runs on', () => {
    expect(isOnHold('Cancelled', 'Running')).toBe(false);
  });

  it('is false for a class that is not cancelled, whatever the group is doing', () => {
    expect(isOnHold('Scheduled', 'Stopped')).toBe(false);
    expect(isOnHold('Completed', 'Stopped')).toBe(false);
  });

  it('is false for an archived group, which is retired rather than paused', () => {
    expect(isOnHold('Cancelled', 'Archived')).toBe(false);
  });

  it('is false for a standalone class, which has no group at all', () => {
    expect(isOnHold('Cancelled', null)).toBe(false);
    expect(isOnHold('Cancelled', undefined)).toBe(false);
  });
});
