import { FormControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { normaliseStudentCode, studentCodeOrEmail } from './student-code.utils';

describe('student codes', () => {
  it('reads a code however a family types it', () => {
    expect(normaliseStudentCode('MV-48213')).toBe('MV-48213');
    expect(normaliseStudentCode('mv48213')).toBe('MV-48213');
    expect(normaliseStudentCode(' 48 213 ')).toBe('MV-48213');
  });

  it('refuses what is not a code', () => {
    expect(normaliseStudentCode('MV-4821')).toBeNull();
    expect(normaliseStudentCode('MV-08213')).toBeNull();
    expect(normaliseStudentCode('someone@example.test')).toBeNull();
  });

  it('accepts a code or an email for signing in, and nothing else', () => {
    const check = (value: string) =>
      studentCodeOrEmail(new FormControl(value, { nonNullable: true }));
    expect(check('MV-48213')).toBeNull();
    expect(check('admin@example.test')).toBeNull();
    expect(check('admin')).toEqual({ codeOrEmail: true });
  });
});
