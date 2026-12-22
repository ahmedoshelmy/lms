import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AttendanceStatus } from '../../../core/enums/AttendanceStatus';
import { Role } from '../../../core/interfaces/Role';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { AuthService } from '../../../core/services/auth.service';
import { LmsService } from '../../../core/services/lms.service';
import { OperationsService } from '../../../core/services/operations.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SessionDetailComponent } from './session-detail.component';
import { NOT_STARTED } from '../../../testing/check-in-test-data';

@Component({ template: '' })
class Blank {}

const HOUR = 60 * 60 * 1000;

const THREE_CHILDREN = [
  { id: 1, studentId: 21, studentName: 'Sara Ahmed', status: null },
  { id: 2, studentId: 22, studentName: 'Omar Ali', status: null },
  { id: 3, studentId: 23, studentName: 'Laila Mahmoud', status: null },
];

/** A class `hoursAgo` hours ago with three children, nobody marked yet. */
function session(hoursAgo: number, attendances: unknown[] = THREE_CHILDREN): ScheduleSession {
  return {
    id: 7,
    topic: 'Loops',
    groupName: 'Python L1 – Sat',
    instructorId: 3,
    instructorName: 'Mona',
    startsAt: new Date(Date.now() - hoursAgo * HOUR).toISOString(),
    endsAt: new Date(Date.now() - hoursAgo * HOUR + 1.5 * HOUR).toISOString(),
    durationMinutes: 90,
    status: 'Scheduled',
    attendances,
  } as unknown as ScheduleSession;
}

/**
 * The register: what an instructor does after every class. Driven through
 * the page's own buttons, as a person would.
 */
function render(
  opts: {
    hoursAgo?: number;
    role?: Role;
    userId?: number;
    save?: () => unknown;
    roster?: unknown[];
  } = {}
) {
  const role = opts.role ?? Role.Instructor;
  const saveBulkAttendance = vi.fn<(id: number, items: unknown[]) => unknown>(
    opts.save ?? (() => of({}))
  );
  const notify = { showSuccess: vi.fn(), showWarn: vi.fn(), showError: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'schedule', component: Blank }]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { paramMap: convertToParamMap({ id: '7' }) },
          paramMap: of(convertToParamMap({ id: '7' })),
        },
      },
      {
        provide: LmsService,
        useValue: {
          getSessionDetails: () => of(session(opts.hoursAgo ?? 2, opts.roster)),
          getSessionTrials: () => of([]),
          getSessionSyllabus: () => of(null),
          getCheckIn: () => of(NOT_STARTED),
          getInstructors: () => of([]),
          // A class with no group lets operations change its roll here.
          getStudents: () => of([]),
          saveBulkAttendance,
        },
      },
      { provide: OperationsService, useValue: { registerSaved: () => undefined } },
      { provide: NotificationService, useValue: notify },
      {
        provide: AuthService,
        // The class (instructorId 3) is this instructor's unless told otherwise.
        useValue: { hasRole: (r: Role) => r === role, getUserId: () => opts.userId ?? 3 },
      },
    ],
  });
  const fixture = TestBed.createComponent(SessionDetailComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  const saveButton = () =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Save Attendance'));
  const press = (label: string) => {
    button(label)!.click();
    fixture.detectChanges();
  };
  return {
    fixture,
    el,
    page: fixture.componentInstance,
    saveBulkAttendance,
    notify,
    button,
    saveButton,
    press,
  };
}

describe('Taking the register', () => {
  it('offers no register for a class with nobody on its roll', () => {
    // AR-060: "Mark all present" on an empty roll used to enable Save, and the
    // empty register went through as a success with the class marked taught.
    const { el, fixture, page, saveButton, saveBulkAttendance } = render({ roster: [] });

    page.bulkSetStatus('Present');
    fixture.detectChanges();
    page.saveAttendance();

    expect(saveBulkAttendance).not.toHaveBeenCalled();
    expect(page.hasUnsavedChanges()).toBe(false);
    expect(saveButton()?.disabled ?? true).toBe(true);
    expect(el.textContent).toContain('Ask operations to add the children');
  });

  it('sends the whole class in one request once everyone is marked', () => {
    const { page, press, saveButton, saveBulkAttendance, notify } = render();

    press('Mark Sara Ahmed present');
    press('Mark Omar Ali absent');
    // Not everyone yet: saving waits.
    expect(saveButton()!.disabled).toBe(true);

    press('Mark Laila Mahmoud present');
    expect(saveButton()!.disabled).toBe(false);
    saveButton()!.click();

    expect(saveBulkAttendance).toHaveBeenCalledTimes(1);
    expect(saveBulkAttendance).toHaveBeenCalledWith(7, [
      { studentId: 21, status: AttendanceStatus.Present, taskDone: null, assignmentDone: null },
      { studentId: 22, status: AttendanceStatus.Absent, taskDone: null, assignmentDone: null },
      { studentId: 23, status: AttendanceStatus.Present, taskDone: null, assignmentDone: null },
    ]);
    expect(notify.showSuccess).toHaveBeenCalled();
    expect(page.hasUnsavedChanges()).toBe(false);
  });

  it('carries the task and assignment marks with the register', () => {
    const { page, saveBulkAttendance } = render();
    page.bulkSetStatus('Present');
    // Everyone: not asked -> done.
    for (const record of page.records()) page.cycleTask(record, 'task');
    // Sara: done -> not done.
    page.cycleTask(page.records()[0], 'task');

    page.saveAttendance();

    const sent = saveBulkAttendance.mock.calls[0][1] as { taskDone: boolean | null }[];
    expect(sent.map((r) => r.taskDone)).toEqual([false, true, true]);
  });

  it('refuses a half-marked register and shows who is left', () => {
    const { page, saveBulkAttendance, notify } = render();
    page.setStatus(page.records()[0], 'Present');

    page.saveAttendance();

    expect(saveBulkAttendance).not.toHaveBeenCalled();
    expect(notify.showWarn).toHaveBeenCalled();
    expect(page.rosterStatusFilter()).toBe('Pending');
  });

  it('keeps the marks, and the page unsaved, when the server refuses them', () => {
    const { page, notify } = render({ save: () => throwError(() => new Error('refused')) });
    page.bulkSetStatus('Present');

    page.saveAttendance();

    expect(notify.showSuccess).not.toHaveBeenCalled();
    expect(page.records().every((r) => r.status === 'Present')).toBe(true);
    expect(page.hasUnsavedChanges()).toBe(true);
  });

  it('stays open to the instructor who taught it after a day, as a late register', () => {
    const { page, press } = render({ hoursAgo: 30 });

    expect(page.isLateEntry()).toBe(true);
    press('Mark Sara Ahmed present');
    expect(page.records()[0].status).toBe('Present');
  });

  it('is not for an instructor who did not teach the class', () => {
    const { page, button } = render({ userId: 9 });

    expect(button('Mark Sara Ahmed present')).toBeNull();
    page.setStatus(page.records()[0], 'Present');
    expect(page.records()[0].status).toBe('Pending');
  });

  it('leaves it open to operations after the window, as a late entry', () => {
    const { page, press } = render({ hoursAgo: 30, role: Role.Admin });

    expect(page.isLateEntry()).toBe(true);
    press('Mark Sara Ahmed present');
    expect(page.records()[0].status).toBe('Present');
  });

  it('cannot be taken before the class', () => {
    const { page } = render({ hoursAgo: -48 });

    page.bulkSetStatus('Present');

    expect(page.records().every((r) => r.status === 'Pending')).toBe(true);
    expect(page.hasUnsavedChanges()).toBe(false);
  });
});
