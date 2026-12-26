import { FamilyAccessStatus } from './User';

export interface StudentDetails {
  id: number;
  name: string;
  email?: string;
  phone?: string;
  createdAt: string;
  /** The code the family signs in with, such as MV-48213. */
  studentCode?: string | null;
  familyAccess?: FamilyAccessStatus | null;
  invitedAt?: string | null;
  inviteExpiresAt?: string | null;
  activatedAt?: string | null;
  /**
   * Every group they have been in, newest first. The ones they are in now are
   * those with no `leftAt` -- there may be more than one, since a child can be
   * learning two things at once.
   */
  groupHistory: StudentGroup[];
  attendanceHistory: StudentAttendanceRecord[];
  upcomingSessions: StudentUpcomingSession[];
}

export interface StudentGroup {
  groupId: number;
  groupName: string;
  status: string;
  joinedAt: string;
  leftAt: string | null;
  /** Who teaches it. Printed on the certificate. */
  instructorName: string | null;
  /** Classes a week, which is what turns a session count into a length. */
  sessionsPerWeek: number;
  courses: StudentCourse[];
}

export interface StudentCourse {
  groupCourseId: number;
  title: string;
  topic: string;
  level: string;
  /** How far the group has got, and how long the course runs. */
  currentSessionNumber: number;
  totalSessions: number;
  isCompleted: boolean;
  /** The day the last class was taught. Null while the course is still running. */
  completedAt: string | null;
}

export interface StudentAttendanceRecord {
  sessionId: number;
  topic: string;
  startsAt: string;
  endsAt: string;
  sessionStatus: string;
  attendanceStatus: string;
  courseTitle: string;
  groupName: string;
  instructorName: string;
}

export interface StudentUpcomingSession {
  sessionId: number;
  topic: string;
  startsAt: string;
  endsAt: string;
  /** The time it was first due, when it was moved. */
  movedFrom?: string | null;
  status: string;
  type: string;
  location: string | null;
  courseTitle: string;
  groupName: string;
  instructorName: string;
}
