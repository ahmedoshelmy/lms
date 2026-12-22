import { normaliseStudentCode } from '../../../core/utils/student-code.utils';

/** The same rules the server applies (`PasswordRules.WhyNotAccepted`). */
export const PASSWORD_MINIMUM_LENGTH = 8;

/** Why the server would refuse this password, or null when it would take it. */
export function whyPasswordRefused(password: string, studentCode?: string | null): string | null {
  if (password.length < PASSWORD_MINIMUM_LENGTH) {
    return `Use at least ${PASSWORD_MINIMUM_LENGTH} characters.`;
  }
  if (password.trim().toLowerCase() === 'pass2word') {
    return 'That password was shared by many accounts. Choose your own.';
  }
  if (studentCode && normaliseStudentCode(password) === studentCode) {
    return 'Do not use the student code as the password.';
  }
  return null;
}
