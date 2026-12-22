import { Role } from './Role';

export type FamilyAccessStatus = 'NotInvited' | 'Invited' | 'InviteExpired' | 'Active';

/** A one-time link for a family to set their password, from `POST students/{id}/invite`. */
export interface FamilyInvite {
  token: string;
  studentCode: string;
  studentName: string;
  phone?: string | null;
  expiresAt: string;
  /** The family had a password already: this link replaces it. */
  replacesPassword: boolean;
}

export interface User {
  id: number;
  name: string;
  email?: string;
  phone?: string;
  role: Role;
  accessToken?: string;

  /** Students only: the code the family signs in with, such as MV-48213. */
  studentCode?: string | null;

  /**
   * Students only: how far the family's account has got -- NotInvited,
   * Invited, InviteExpired or Active.
   */
  familyAccess?: FamilyAccessStatus | null;
  invitedAt?: string | null;
  inviteExpiresAt?: string | null;
  activatedAt?: string | null;

  /**
   * Students only: every group they are in now. A child may be learning two
   * things at once, so each place carries its own progress and its own renewal
   * question -- one course can be finishing while the other has just begun.
   */
  groups?: StudentMembership[];
  createdAt?: string;
  /** Instructors only: the most they should teach in a week, in minutes. */
  weeklyCapacityMinutes?: number | null;

  /**
   * When the account was switched off, or null while in use. A deactivated
   * account cannot sign in and is left out of every picker, but keeps its history.
   */
  deactivatedAt?: string | null;

  /** Students only: classes left on whichever of their courses ends soonest. */
  sessionsRemaining?: number | null;

  /**
   * Students only: one of their courses is within two classes of its end, so
   * somebody should ask whether they are carrying on. Worked out from the
   * course, so it appears and clears itself as classes are taught.
   */
  renewalDue?: boolean;

  /** Students only: every renewal now due has been dealt with by a colleague. */
  renewalHandled?: boolean;
}

/** One place a student holds in a group. */
export interface StudentMembership {
  groupId: number;
  groupName: string;
  /** Running, Completed, Stopped or Archived. */
  groupStatus: string;
  sessionsRemaining?: number | null;
  renewalDue: boolean;
  renewalHandled: boolean;
  renewalHandledAt?: string | null;
  renewalHandledByName?: string | null;
}

/**
 * One row of the create-many form. Only the name is required: a school often
 * has the name before it has anything else, and a row may name its own group,
 * so one intake can be split across several groups in a single pass.
 */
export interface NewStudentRow {
  name: string;
  email?: string;
  phone?: string;
  groupId?: number;
}

export interface StudentsCreated {
  created: User[];
  addedToGroups: number;
}

export interface CreateUserPayload {
  name: string;
  email?: string;
  phone?: string;
  /** Staff only. A student has none until the family sets one from an invite. */
  password?: string;
  role: Role;
  /** Students only: a group to put them in. */
  groupId?: number;
  /** Instructors only: the most they should teach in a week, in minutes. */
  weeklyCapacityMinutes?: number | null;
}

/**
 * An edit. The server changes email, phone and the weekly limit only when they
 * are sent: leave one out to keep it, send null to clear it.
 */
export interface UpdateUserPayload {
  name: string;
  email?: string | null;
  phone?: string | null;
  password?: string;
  role: Role;
  /** Students only: a group to add them to. Leaving one is its own action. */
  groupId?: number;
  /** Instructors only: the most they should teach in a week, in minutes. */
  weeklyCapacityMinutes?: number | null;
}
