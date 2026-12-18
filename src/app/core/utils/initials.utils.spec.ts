import { describe, expect, it } from 'vitest';
import { initials } from './initials.utils';

describe('initials', () => {
  it('takes the first letter of the first two names, in capitals', () => {
    expect(initials('mona adel')).toBe('MA');
    expect(initials('Sara Ahmed Ali')).toBe('SA');
    expect(initials('Omar')).toBe('O');
  });

  it('falls back when there is no name', () => {
    expect(initials('')).toBe('');
    expect(initials(undefined, 'User')).toBe('U');
    expect(initials(null, 'Instructor')).toBe('I');
  });
});
