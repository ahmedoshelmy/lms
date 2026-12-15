export interface SessionAttendanceItem {
  id: number;
  studentId: number;
  studentName: string;
  studentEmail: string;
  status: string;
  /** Did the session's task, handed in the assignment, or was not asked. */
  taskDone?: boolean | null;
  assignmentDone?: boolean | null;
}

export interface ScheduleSession {
  id: number;
  groupCourseId?: number;
  courseLevelId?: number;
  courseId?: number;
  courseTitle: string;
  groupName: string;
  groupId?: number;
  topic: string;
  sessionNumber: number;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  instructorId: number;
  instructorName: string;
  instructorEmail?: string;
  location?: string;
  status: string;
  orderIndex: number;
  currentSessionNumber: number;
  totalSessions: number;
  type: string;
  cancellationReason?: string;

  /** Whose doing it was: Instructor, Parents or Holiday. */
  cancellationCause?: string | null;

  /**
   * The standing of the group this class belongs to -- Running, Stopped,
   * Completed or Archived -- and absent for a standalone class with no group.
   *
   * Read only to tell a class called off on its own from one that is off
   * because its group is on hold. See `isOnHold` in `core/utils/cancellation.utils`.
   */
  groupStatus?: string | null;
  attendances?: SessionAttendanceItem[];
}

export interface CreateStandaloneSessionPayload {
  instructorId: number;
  type: number | string; // 2 = MakeupSession, 3 = TrialSession, 4 = RecapSession
  startsAt: string;
  endsAt: string;
  topic: string;
  location?: string;
  studentIds?: number[];
  groupCourseId?: number;
}

export interface UpdateSessionPayload {
  topic?: string;
  instructorId?: number;
  startsAt?: string;
  endsAt?: string;
  location?: string;
  status?: number | string;
}

export interface ApplySessionForwardPayload {
  topic?: string;
  instructorId?: number;
  startsAt?: string;
  endsAt?: string;
  location?: string;
  status?: number | string;
  /**
   * Move the group's weekly slot along with the classes, so the next course
   * is generated at the new time. The server reads this name; the page once
   * sent `updateWeeklySchedule`, which it ignored.
   */
  updateGroupSchedule: boolean;
}

/** A request to tell instructors about their week, now rather than on Thursday. */
export interface SendScheduleDigest {
  /**
   * Only instructors whose classes have moved. The weekly one goes to
   * everybody on purpose; a reminder sent after rearranging two groups usually
   * should not reach the eight people it did not touch.
   */
  onlyChanged: boolean;
  /** A line from operations, put above the usual text. */
  note?: string | null;
}

export interface ScheduleDigestResult {
  notified: number;
  /** Left out because nothing of theirs had changed. */
  skipped: number;
}
