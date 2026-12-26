import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, GroupStudent } from '../../../core/interfaces/Group';
import { Role } from '../../../core/interfaces/Role';
import { User } from '../../../core/interfaces/User';
import { AuthService } from '../../../core/services/auth.service';
import { CertificateService } from '../../../core/services/certificate.service';
import { LmsService } from '../../../core/services/lms.service';
import { NotificationService } from '../../../core/services/notification.service';
import { GroupDetailComponent } from './group-detail.component';

const GROUP = {
  id: 5,
  name: 'Python L1 – Sat',
  status: 'Running',
  startDate: '2026-11-01T00:00:00',
  endDate: null,
  defaultInstructorId: 3,
  schedules: [],
  students: [],
  courses: [],
} as unknown as Group;

/** The group as a write answers with it: the whole group, as GET /groups/{id} has it. */
const UPDATED = { ...GROUP, name: 'Python L1 – Sat (updated)' } as Group;

const SARA = {
  id: 21,
  name: 'Sara Ahmed',
  email: 'sara@example.test',
  phone: '+20 100 000 0021',
  role: Role.Student,
} as User;

/**
 * The group page's everyday jobs, ahead of splitting the component (F-09):
 * whatever the split, these have to keep working the same way.
 */
describe('GroupDetailComponent workflows', () => {
  let lms: Record<string, ReturnType<typeof vi.fn>>;
  let notify: Record<string, ReturnType<typeof vi.fn>>;
  let page: GroupDetailComponent;
  let reloads: number;

  beforeEach(() => {
    lms = {
      getStudents: vi.fn(() => of([SARA, { ...SARA, id: 3, name: 'Mona', role: Role.Instructor }])),
      updateUser: vi.fn(() => of({})),
      addStudentsToGroup: vi.fn(() => of(UPDATED)),
      getStudentDetails: vi.fn(() => of({ id: 21, phone: '+20 100 000 0021' })),
      getGroupOptions: vi.fn(() =>
        of([
          { id: 5, name: 'Python L1 – Sat', status: 'Running' },
          { id: 8, name: 'Scratch L2 – Sun', status: 'Running' },
        ])
      ),
      getSchedule: vi.fn(() => of([])),
      removeStudentFromGroup: vi.fn(() => of(UPDATED)),
      updateGroupSchedule: vi.fn(() => of(UPDATED)),
      cancelUpcomingGroupSessions: vi.fn(() =>
        of({ cancelledCount: 2, substitutesCreated: 2, shiftedCount: 6 })
      ),
    };
    notify = { showError: vi.fn(), showSuccess: vi.fn(), showWarn: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: lms },
        { provide: NotificationService, useValue: notify },
        {
          provide: AuthService,
          useValue: { hasRole: () => true, getUserId: () => 1, canAccess: () => true },
        },
        { provide: CertificateService, useValue: {} },
      ],
    });
    page = TestBed.createComponent(GroupDetailComponent).componentInstance;
    reloads = 0;
    // The reloads after each change are counted, not performed.
    page.loadGroupDetail = () => void reloads++;
    page.loadGroupHistory = () => undefined;
    page.loadScheduleSessions = () => undefined;
    page.groupId.set(GROUP.id);
    page.group.set(GROUP);
  });

  it('offers only students, and leaves the ticking to the picker', () => {
    page.openAddStudentModal();

    // The instructor in the stub is not offered.
    expect(page.allSystemStudents().map((u) => u.id)).toEqual([21]);
    expect(page.currentStudentIds()).toEqual([]);
  });

  it('tells the picker who is on the group, so it does not offer them again', () => {
    page.group.set({
      ...GROUP,
      students: [{ studentId: 21, studentName: 'Sara Ahmed' }],
    } as unknown as Group);

    expect(page.currentStudentIds()).toEqual([21]);
  });

  it('adds everyone ticked in one request', () => {
    page.openAddStudentModal();

    page.confirmAddStudent([21, 22]);

    // Not through a whole-record user update, which clears a phone left out.
    expect(lms['addStudentsToGroup']).toHaveBeenCalledWith(5, [21, 22]);
    expect(lms['updateUser']).not.toHaveBeenCalled();
    expect(page.showAddStudentModal()).toBe(false);
    // The answer is the whole group: shown as it came, not asked for again.
    expect(page.group()).toEqual(UPDATED);
    expect(reloads).toBe(0);
  });

  it('offers to record the new level once the group has moved up', () => {
    lms['promoteGroupNextLevel'] = vi.fn(() => of(UPDATED));
    expect(page.offerLevelFor()).toBeNull();
    page.confirmPromoteGroup();
    expect(page.offerLevelFor()).toBe(GROUP.id);
  });

  it('offers it for a course that starts at once, not for one queued behind another', () => {
    lms['generateGroupCourseSessions'] = vi.fn(() => of({}));
    const adding = (status: string) => {
      lms['addCourseToGroup'] = vi.fn(() => of({ courses: [{ id: 50, courseId: 9, status }] }));
      page.offerLevelFor.set(null);
      page.selectedCourseIdToAdd.set(9);
      page.confirmAddCourse();
      return page.offerLevelFor();
    };
    expect(adding('Pending')).toBeNull();
    expect(adding('Active')).toBe(GROUP.id);
  });

  it('does nothing when nobody is ticked', () => {
    page.openAddStudentModal();
    page.confirmAddStudent([]);

    expect(lms['addStudentsToGroup']).not.toHaveBeenCalled();
  });

  const sara = {
    studentId: 21,
    studentName: 'Sara Ahmed',
    studentEmail: 'sara@example.test',
  } as GroupStudent;

  it('renames a student without reading them first, and without a group the server ignores', () => {
    page.openEditStudentModal(sara);
    page.editFormName.set('Sara A. Ahmed');

    page.saveStudentChanges();

    // The phone is left out, which the server now leaves alone.
    expect(lms['getStudentDetails']).not.toHaveBeenCalled();
    expect(lms['updateUser']).toHaveBeenCalledWith(21, {
      name: 'Sara A. Ahmed',
      email: 'sara@example.test',
      role: Role.Student,
    });
    expect(lms['addStudentsToGroup']).not.toHaveBeenCalled();
    expect(lms['removeStudentFromGroup']).not.toHaveBeenCalled();
  });

  it('offers the group as what will happen: stay, leave, or also join another', () => {
    page.openEditStudentModal(sara);

    expect(page.editGroupOptions().map((o) => o.label)).toEqual([
      'Stays in Python L1 – Sat',
      'Leaves Python L1 – Sat',
      'Also joins Scratch L2 – Sun',
    ]);
  });

  it('takes them off this group when they leave it, which used to report success and do nothing', () => {
    page.openEditStudentModal(sara);
    page.editFormGroupId.set(GroupDetailComponent.LeaveGroup);

    page.saveStudentChanges();

    expect(lms['updateUser']).not.toHaveBeenCalled();
    expect(lms['removeStudentFromGroup']).toHaveBeenCalledWith(5, 21);
    expect(page.group()).toEqual(UPDATED);
    expect(notify['showSuccess'].mock.calls[0][0]).toContain('has left');
  });

  it('adds them to another group as well, and says they stay in this one', () => {
    page.openEditStudentModal(sara);
    page.editFormGroupId.set(8);

    page.saveStudentChanges();

    expect(lms['addStudentsToGroup']).toHaveBeenCalledWith(8, [21]);
    expect(lms['removeStudentFromGroup']).not.toHaveBeenCalled();
    expect(notify['showSuccess'].mock.calls[0][0]).toContain('still in Python L1 – Sat');
  });

  it("asks for this group's classes, eight weeks back to twelve ahead", () => {
    // The real loader, not the stub the other tests use.
    const fresh = TestBed.createComponent(GroupDetailComponent).componentInstance;
    fresh.groupId.set(GROUP.id);

    fresh.loadScheduleSessions();

    const [from, to, groupId] = lms['getSchedule'].mock.calls.at(-1)! as [Date, Date, number];
    expect(groupId).toBe(5);
    const weeks = (d: Date) => Math.round((d.getTime() - Date.now()) / (7 * 86_400_000));
    expect(weeks(from)).toBe(-8);
    expect(weeks(to)).toBe(12);
    // Midnight, so the address is the same all day.
    expect(from.getHours() + from.getMinutes() + from.getSeconds()).toBe(0);

    fresh.showEarlierSessions();
    const [earlier] = lms['getSchedule'].mock.calls.at(-1)! as [Date];
    expect(weeks(earlier)).toBe(-20);
  });

  it('says the classes could not be loaded, rather than that there are none', () => {
    lms['getSchedule'].mockReturnValue(throwError(() => new Error('down')));
    const fresh = TestBed.createComponent(GroupDetailComponent).componentInstance;
    fresh.groupId.set(GROUP.id);

    fresh.loadScheduleSessions();

    expect(fresh.scheduleFailed()).toBe(true);
  });

  it('removes a student only from this group, and shows the group again', () => {
    page.removeStudent({ studentId: 21, studentName: 'Sara Ahmed' } as GroupStudent);

    expect(lms['removeStudentFromGroup']).toHaveBeenCalledWith(5, 21);
    expect(page.group()).toEqual(UPDATED);
    expect(reloads).toBe(0);
  });

  it('will not save a week with no class in it', () => {
    page.editScheduleSlots.set([]);
    page.saveSchedule();

    expect(lms['updateGroupSchedule']).not.toHaveBeenCalled();
    expect(notify['showError']).toHaveBeenCalled();
  });

  it('saves the weekly slots, leaving out a location nobody gave', () => {
    page.editScheduleSlots.set([
      { dayOfWeek: 'Saturday', startTime: '10:00', endTime: '11:30', location: '' },
    ] as never);
    page.editScheduleUpdateUpcoming.set(true);

    page.saveSchedule();

    expect(lms['updateGroupSchedule']).toHaveBeenCalledWith(5, {
      schedules: [
        { dayOfWeek: 'Saturday', startTime: '10:00', endTime: '11:30', location: undefined },
      ],
      updateUpcomingSessions: true,
    });
  });

  describe('pausing the group', () => {
    beforeEach(() => page.openHoldModal());

    it('pauses a number of classes, and not fewer than one', () => {
      page.holdCount.set(0);
      page.submitHoldGroup();
      expect(lms['cancelUpcomingGroupSessions']).not.toHaveBeenCalled();

      page.holdCount.set(2);
      page.submitHoldGroup();
      expect(lms['cancelUpcomingGroupSessions']).toHaveBeenCalledWith(5, {
        reason: 'Holiday / Vacation Break',
        count: 2,
      });
    });

    it('pauses until a date', () => {
      page.holdMode.set('untilDate');
      page.holdUntilDate.set('2026-12-20');
      page.submitHoldGroup();

      expect(lms['cancelUpcomingGroupSessions']).toHaveBeenCalledWith(5, {
        reason: 'Holiday / Vacation Break',
        holdUntilDate: '2026-12-20',
      });
    });

    it('stops it with no end, and does not report that as missing substitutes', () => {
      page.holdMode.set('indefinite');
      page.submitHoldGroup();

      expect(lms['cancelUpcomingGroupSessions']).toHaveBeenCalledWith(5, {
        reason: 'Holiday / Vacation Break',
        indefinite: true,
      });
      const message = notify['showSuccess'].mock.calls[0][0] as string;
      expect(message).toContain('is stopped');
      expect(message).not.toContain('substitute');
    });
  });
});
