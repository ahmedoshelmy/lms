import { KEPT_AND_CANCELLED, deleteOutcome } from './session-delete.utils';

describe('What the server did when asked to delete a class', () => {
  it('reads an empty response as a real delete', () => {
    expect(deleteOutcome(undefined)).toBe('deleted');
    expect(deleteOutcome(null)).toBe('deleted');
  });

  it('reads an empty object as a real delete', () => {
    expect(deleteOutcome({})).toBe('deleted');
  });

  it('reads a message as a class that was kept and called off', () => {
    expect(
      deleteOutcome({ message: 'Session has attendance records and was cancelled instead.' })
    ).toBe('cancelled');
  });

  it('does not take a blank message for an explanation', () => {
    expect(deleteOutcome({ message: '   ' })).toBe('deleted');
  });

  it('says what is now true, not that something failed', () => {
    expect(KEPT_AND_CANCELLED).toContain('called off');
    expect(KEPT_AND_CANCELLED).toContain('stays on the timetable');
  });
});
