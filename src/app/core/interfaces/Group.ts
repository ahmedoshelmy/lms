import { formerNamesText } from '../utils/group-names.utils';
import { GroupCourse, GroupCourseAssignDto, GroupCourseUpdateItemDto } from './GroupCourse';

/**
 * Must match GroupStatus on the API exactly.
 *
 * Both edit screens carried their own copy of this numbered from zero, so
 * saving a Running group sent 0 — not a value the enum has — and saving a
 * Stopped one sent 1, which the API reads as Running. Every status save was
 * wrong by one step. Defined once here so the two cannot drift again.
 */
export const GROUP_STATUS: Record<string, number> = {
  Running: 1,
  Stopped: 2,
  Completed: 3,
  Archived: 4,
};

/** For a status dropdown. Derived from the map so the two cannot disagree. */
export const GROUP_STATUS_OPTIONS: { label: string; value: number }[] = Object.entries(
  GROUP_STATUS
).map(([label, value]) => ({ label, value }));

export interface GroupStudent {
  studentId: number;
  studentName: string;
  studentEmail: string;
  joinedAt: string;
  leftAt?: string;
}

export interface GroupSchedule {
  id: number;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  location?: string;
}

/**
 * Why a running group has nothing on the schedule. Null when it has.
 *
 * Each cause wants a different answer, which is why the group says which one
 * it is rather than leaving operations to work it out.
 */
export type StalledReason = 'Overdue' | 'Finished' | 'NoCourse' | 'NoSchedule' | 'Owed' | 'Gap';

export const STALLED_COPY: Record<StalledReason, { title: string; fix: string }> = {
  Overdue: {
    title: 'Sessions never marked',
    fix: 'Classes sit in the past still marked scheduled. Take the register if they happened, or move them forward if they did not.',
  },
  Finished: {
    title: 'Course taught out',
    fix: 'Every session has been taught. Mark the group completed.',
  },
  NoCourse: {
    title: 'No course assigned',
    fix: 'Nothing can be scheduled until this group has a course.',
  },
  NoSchedule: {
    title: 'No weekly slot',
    fix: 'Give the group a day and time before generating its sessions.',
  },
  Owed: {
    title: 'Sessions missing',
    fix: 'Its progress says sessions remain but they were never created.',
  },
  Gap: {
    title: 'Weeks with nothing',
    fix: 'The group is running but has no class for a fortnight or more, usually because dates freed by an edit were never taken back.',
  },
};

/**
 * A group as `GET /groups` lists it. The list carries counts, not the roll:
 * `students` and `defaultInstructorEmail` come only with one group
 * (`GroupDetail`, from `GET /groups/{id}` and every write).
 */
export interface Group {
  id: number;
  name: string;
  /**
   * What the group was called before, oldest first: a group renamed for a new
   * track (WD-095 to PB-040) is still WD-095 to the people who know it.
   * Missing from an older backend, which is why it is optional.
   */
  formerNames?: string[];
  startDate: string;
  endDate: string;
  status: string;
  location?: string;
  defaultInstructorId: number;
  defaultInstructorName: string;
  studentCount: number;
  /** Set only when a running group has nothing coming up. */
  stalledReason?: StalledReason | null;
  sessionsOwed?: number | null;
  nextSessionAt?: string | null;
  /** Past their date and still marked scheduled. Counted on every group. */
  overdueSessions?: number;
  /**
   * Classes still to come (scheduled, from now on), counted by the server.
   * Missing from an older backend, which is why it is optional.
   */
  upcomingSessions?: number;
  /**
   * Where the group's progress should be, read off the sessions it has
   * actually taught, when that disagrees with what it records. Absent when
   * they agree, which is the normal case.
   */
  progressShouldBe?: number | null;
  /** What that same course records today. Sent alongside progressShouldBe. */
  progressRecorded?: number | null;
  /** The room the group's weekly slot occupies, where it has one. */
  roomName?: string | null;
  /** How many that room seats. Null when nothing about it caps the group. */
  roomStudentCapacity?: number | null;
  schedules?: GroupSchedule[];
  courses: GroupCourse[];
  currentCourseTitle?: string;
  currentCourseLevel?: string;
  currentCourseRemainingSessions?: number;
  nextCourseTitle?: string;
  nextCourseLevel?: string;
  nextCourseTotalSessions?: number;
}

/** One group, with its roll: `GET /groups/{id}`, and the answer to every write to a group. */
export interface GroupDetail extends Group {
  defaultInstructorEmail?: string;
  students?: GroupStudent[];
}

/** The answer to creating a group. */
export interface CreatedGroup extends GroupDetail {
  /** Something worth saying that is not a failure, such as a group created
   *  without the classes it asked for. */
  warning?: string | null;
}

/**
 * How far a group's roll has outgrown the room it meets in, or null when it
 * has not, or when nothing about the room caps it: online, a partner site, or
 * a room whose seating nobody has recorded.
 *
 * Nothing refuses an enrolment over this. A class of thirteen in a room of
 * twelve is a chair to find, not a sale to turn away — but it should not be a
 * surprise on the morning either.
 */
export function seatsOverBy(group: Group): number | null {
  const seats = group.roomStudentCapacity;
  if (seats == null) return null;
  const over = group.studentCount - seats;
  return over > 0 ? over : null;
}

/**
 * A group as GET /groups/options sends it: enough to choose one, without the
 * roll, the courses or the timetable behind it.
 */
export interface GroupSummary {
  id: number;
  name: string;
  status: Group['status'];
  /** "Unassigned" when nobody is. */
  defaultInstructorName?: string;
  /** Names the group had before, oldest first. See {@link Group.formerNames}. */
  formerNames?: string[];
}

/** A group as a picker shows it. */
export interface GroupOption {
  id: number;
  name: string;
  /** What the list shows and what typing searches against. */
  label: string;
  /**
   * The group's former names in one string, searched alongside the label
   * (`filterBy="label,formerNamesText"`) so WD-095 still finds PB-040.
   */
  formerNamesText: string;
  running: boolean;
}

/**
 * Groups arranged for choosing between, which is a different job from listing
 * them.
 *
 * Running groups come first: a student is being put somewhere they will
 * actually be taught, and a finished cohort is almost never the answer. Within
 * that it is by name, which sorts by topic for free — every AI together, every
 * PY together — because the names carry their topic code.
 *
 * The instructor is in the label because sixty-eight codes look alike and the
 * person choosing usually knows whose class they mean. It is searched too, so
 * typing a name narrows to their groups.
 */
export function toGroupOptions(
  groups: readonly GroupSummary[],
  includeUnassigned = false
): GroupOption[] {
  const unassigned: GroupOption[] = includeUnassigned
    ? [{ id: 0, name: '', label: 'No group', formerNamesText: '', running: true }]
    : [];

  return unassigned.concat(
    groups
      .map((group) => {
        const running = (group.status ?? '').toLowerCase() === 'running';
        const instructor = group.defaultInstructorName;

        return {
          id: group.id,
          name: group.name,
          running,
          formerNamesText: formerNamesText(group.formerNames),
          label:
            group.name +
            (instructor && instructor !== 'Unassigned' ? ` — ${instructor}` : '') +
            (running ? '' : ` (${group.status})`),
        };
      })
      .sort((a, b) => {
        if (a.running !== b.running) return a.running ? -1 : 1;
        return a.name.localeCompare(b.name, undefined, { numeric: true });
      })
  );
}

export interface GroupScheduleSlot {
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  location?: string;
}

export interface CreateGroupPayload {
  name: string;
  startDate: string;
  endDate: string;
  defaultInstructorId: number;
  status?: number;
  location?: string;
  courses?: GroupCourseAssignDto[];
  courseLevels?: GroupCourseAssignDto[];
  schedules?: GroupScheduleSlot[];
  generateSessions?: boolean;
  sessionsStartFrom?: string;
}

export interface UpdateGroupPayload {
  name: string;
  startDate: string;
  /**
   * Shown read-only on edit: the server works it out from the group's last
   * class. Null for a group with no classes yet, which is what it sends back.
   */
  endDate: string | null;
  defaultInstructorId: number;
  status: number;
  location?: string;
  schedules?: GroupScheduleSlot[];
  courses?: GroupCourseUpdateItemDto[];
  updateUpcomingSessions?: boolean;
}

export interface UpdateGroupSchedulePayload {
  schedules: GroupScheduleSlot[];
  updateUpcomingSessions: boolean;
}

export interface GenerateCustomSessionsPayload {
  groupCourseId: number;
  count?: number;
  startFromDate?: string;
  includeTodayIfMatching: boolean;
}

export interface CancelUpcomingSessionsPayload {
  groupCourseId?: number;
  count?: number;
  holdUntilDate?: string;
  /**
   * Hold the group until somebody says otherwise: every class it has booked is
   * called off and the group stopped, with nothing on the schedule until it is
   * set Running again. For a break whose end nobody knows yet.
   */
  indefinite?: boolean;
  reason?: string;
}

export interface CancelUpcomingSessionsResult {
  cancelledCount: number;
  substitutesCreated: number;
  shiftedCount: number;
  cancelledSessionIds: number[];
  substituteSessionIds: number[];
}
