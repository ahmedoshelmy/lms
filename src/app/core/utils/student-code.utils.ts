import { AbstractControl, ValidationErrors } from '@angular/forms';

/**
 * Student codes, as the server writes them: `MV-` and five digits. A family
 * may type it with or without the prefix, the dash or spaces; the server reads
 * it the same way (`StudentCodes.Normalise`).
 */
export function normaliseStudentCode(typed: string): string | null {
  const compact = typed.replace(/[\s-]/g, '').toUpperCase();
  const match = /^(?:MV)?([1-9][0-9]{4})$/.exec(compact);
  return match ? `MV-${match[1]}` : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A sign-in name is a student code or an email address. */
export function studentCodeOrEmail(control: AbstractControl<string>): ValidationErrors | null {
  const value = (control.value ?? '').trim();
  if (!value) return null;
  return normaliseStudentCode(value) || EMAIL.test(value) ? null : { codeOrEmail: true };
}
