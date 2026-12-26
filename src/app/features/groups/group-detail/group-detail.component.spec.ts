import { ConfirmService } from '../../../core/services/confirm.service';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Group } from '../../../core/interfaces/Group';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { AuthService } from '../../../core/services/auth.service';
import { CertificateService } from '../../../core/services/certificate.service';
import { LmsService } from '../../../core/services/lms.service';
import { NotificationService } from '../../../core/services/notification.service';
import { GroupDetailComponent } from './group-detail.component';

/** A group with one saved course, no location and no classes yet. */
const GROUP = {
  id: 5,
  name: 'Python L1 – Sat',
  status: 'Running',
  startDate: '2026-11-01T00:00:00',
  endDate: null,
  defaultInstructorId: 3,
  location: null,
  schedules: [],
  students: [],
  courses: [
    {
      id: 41,
      courseId: 410,
      courseLevelId: 7,
      title: 'Python Level 1',
      level: 1,
      totalSessions: 12,
      currentSessionNumber: 1,
      status: 'Active',
    },
  ],
} as unknown as Group;

describe('GroupDetailComponent Manage Group dialog', () => {
  let lms: { updateGroup: ReturnType<typeof vi.fn>; getSchedule: ReturnType<typeof vi.fn> };
  let notify: { showError: ReturnType<typeof vi.fn>; showSuccess: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    lms = { updateGroup: vi.fn(() => of(GROUP)), getSchedule: vi.fn(() => of([])) };
    notify = { showError: vi.fn(), showSuccess: vi.fn() };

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
  });

  function openManageGroup() {
    const component = TestBed.createComponent(GroupDetailComponent).componentInstance;
    // Not loaded from the server here; the reload after saving is not under test.
    component.loadGroupDetail = () => undefined;
    component.groupId.set(GROUP.id);
    component.group.set(GROUP);
    component.openEditModal();
    return component;
  }

  it('does not fill in a location nobody chose', () => {
    const component = openManageGroup();

    expect(component.formLocation).toBe('');
    expect(component.editScheduleSlots().every((s) => s.location === '')).toBe(true);
  });

  it('saves a group that has no end date yet, with its start date standing in', () => {
    const component = openManageGroup();

    component.saveGroup();

    expect(notify.showError).not.toHaveBeenCalled();
    expect(lms.updateGroup).toHaveBeenCalledTimes(1);
    // Not null: the server refuses it with a 400, and works the end date out
    // from the group's classes itself.
    expect(lms.updateGroup.mock.calls[0][1].endDate).toBe('2026-11-01');
  });

  it('sends a saved course to the removal dialog instead of dropping it', () => {
    const component = openManageGroup();

    component.removeCourseFromUnifiedEdit(0);

    expect(TestBed.inject(ConfirmService).pending()?.header).toBe('Remove Course from Group');
    expect(component.editCourseItems().length).toBe(1);
  });

  it('shows the group the save answered with, rather than asking for it again', () => {
    const component = openManageGroup();
    let reloads = 0;
    component.loadGroupDetail = () => void reloads++;
    lms.updateGroup.mockReturnValue(of({ ...GROUP, name: 'Renamed' }));

    component.saveGroup();

    expect(component.group()?.name).toBe('Renamed');
    expect(reloads).toBe(0);
  });
});

describe('GroupDetailComponent header', () => {
  function render(group: Group, classes: ScheduleSession[] = []) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        // Every read answers with nothing; the group is set by hand below.
        { provide: LmsService, useValue: new Proxy({}, { get: () => () => of([]) }) },
        { provide: NotificationService, useValue: { showError: vi.fn(), showSuccess: vi.fn() } },
        {
          provide: AuthService,
          useValue: { hasRole: () => true, getUserId: () => 1, canAccess: () => true },
        },
        { provide: CertificateService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(GroupDetailComponent);
    const component = fixture.componentInstance;
    component.loadGroupDetail = () => undefined;
    component.loading.set(false);
    component.group.set(group);
    component.sessions.set(classes);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('names what a group renamed for a new track used to be called, newest first', () => {
    const page = render({ ...GROUP, name: 'PB-040', formerNames: ['WD-090', 'WD-095'] });

    expect(page.querySelector('h1')?.textContent?.trim()).toBe('PB-040');
    expect(page.textContent).toContain('Formerly WD-095, WD-090');
  });

  it('says nothing for a group that never had another name', () => {
    const page = render({ ...GROUP, formerNames: [] });

    expect(page.textContent).not.toContain('Formerly');
  });

  it('names each class by its level and its own number, not how far the group has got', () => {
    const cls = (id: number, sessionNumber: number) =>
      ({
        id,
        sessionNumber,
        topic: `Session ${sessionNumber}`,
        courseTitle: 'Flutter Level 2',
        groupId: GROUP.id,
        groupCourseId: 1166,
        currentSessionNumber: 13,
        totalSessions: 12,
        type: 'GroupSession',
        status: 'Completed',
        startsAt: '2026-09-19T15:00:00Z',
      }) as unknown as ScheduleSession;

    const text = render(GROUP, [cls(1, 2), cls(2, 3)]).textContent;

    expect(text).toContain('Level 2 · Session 2');
    expect(text).toContain('Level 2 · Session 3');
    expect(text).not.toContain('S13');
  });
});

describe('GroupDetailComponent moving several children', () => {
  function setUp() {
    const moveStudentsToGroup = vi.fn(() => of(GROUP));
    const notify = { showError: vi.fn(), showSuccess: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LmsService,
          useValue: {
            moveStudentsToGroup,
            getGroupOptions: () =>
              of([
                { id: 5, name: 'Python L1 – Sat' },
                { id: 9, name: 'AR-060' },
              ]),
          },
        },
        { provide: NotificationService, useValue: notify },
        {
          provide: AuthService,
          useValue: { hasRole: () => true, getUserId: () => 1, canAccess: () => true },
        },
        { provide: CertificateService, useValue: {} },
      ],
    });
    const component = TestBed.createComponent(GroupDetailComponent).componentInstance;
    const reloads: number[] = [];
    component.loadGroupDetail = (id: number) => void reloads.push(id);
    component.group.set({
      ...GROUP,
      students: [
        { studentId: 21, studentName: 'Sara Ahmed', studentEmail: 's@x.eg', joinedAt: '' },
        { studentId: 22, studentName: 'Omar Ali', studentEmail: 'o@x.eg', joinedAt: '' },
      ],
    } as unknown as Group);
    return { component, moveStudentsToGroup, notify, reloads };
  }

  it('moves the ticked children in one request that names the group they leave', () => {
    const { component, moveStudentsToGroup, notify, reloads } = setUp();

    component.openMoveModal();
    expect(component.moveTargetOptions().map((o) => o.id)).toEqual([9]);

    component.moveTargetId.set(9);
    component.movePicked.set([21, 22]);
    component.confirmMove();

    expect(moveStudentsToGroup).toHaveBeenCalledTimes(1);
    expect(moveStudentsToGroup).toHaveBeenCalledWith(9, [21, 22], GROUP.id);
    expect(notify.showSuccess).toHaveBeenCalledWith(
      '2 students moved from Python L1 – Sat to AR-060.'
    );
    expect(component.showMoveModal()).toBe(false);
    expect(reloads).toEqual([GROUP.id]);
  });

  it('sends nothing until a group and somebody to move are chosen', () => {
    const { component, moveStudentsToGroup } = setUp();

    component.openMoveModal();
    component.movePicked.set([21]);
    component.confirmMove();

    expect(moveStudentsToGroup).not.toHaveBeenCalled();
  });
});
