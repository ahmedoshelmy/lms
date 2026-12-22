import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../../core/interfaces/Role';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { LmsService } from '../../../core/services/lms.service';
import { OperationsService } from '../../../core/services/operations.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SessionDetailComponent } from './session-detail.component';
import { NOT_STARTED } from '../../../testing/check-in-test-data';

@Component({ template: '' })
class Blank {}

const HOUR = 60 * 60 * 1000;

/** A class two hours ago with three children on the roll, nobody marked. */
function session(groupId: number | undefined): ScheduleSession {
  return {
    id: 7,
    topic: 'Loops',
    groupId,
    groupName: 'Python L1 – Sat',
    instructorId: 3,
    instructorName: 'Mona',
    startsAt: new Date(Date.now() - 2 * HOUR).toISOString(),
    endsAt: new Date(Date.now() - 0.5 * HOUR).toISOString(),
    durationMinutes: 90,
    status: 'Scheduled',
    attendances: [
      { id: 1, studentId: 21, studentName: 'Sara Ahmed', status: null },
      { id: 2, studentId: 22, studentName: 'Omar Ali', status: null },
      { id: 3, studentId: 23, studentName: 'Laila Mahmoud', status: null },
    ],
  } as unknown as ScheduleSession;
}

function render(opts: { role?: Role; groupId?: number | undefined; agree?: boolean } = {}) {
  const role = opts.role ?? Role.Admin;
  const groupId = 'groupId' in opts ? opts.groupId : 12;
  const removeStudentFromGroup = vi.fn<(groupId: number, studentId: number) => unknown>(() =>
    of({})
  );
  const ask = vi.fn(() => Promise.resolve(opts.agree ?? true));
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
          getSessionDetails: () => of(session(groupId)),
          getSessionTrials: () => of([]),
          getSessionSyllabus: () => of(null),
          getCheckIn: () => of(NOT_STARTED),
          getInstructors: () => of([]),
          // A class with no group lets operations change its roll here.
          getStudents: () => of([]),
          saveBulkAttendance: vi.fn(() => of({})),
          removeStudentFromGroup,
        },
      },
      { provide: OperationsService, useValue: { registerSaved: () => undefined } },
      { provide: NotificationService, useValue: notify },
      { provide: ConfirmService, useValue: { ask } },
      {
        provide: AuthService,
        useValue: { hasRole: (r: Role) => r === role, getUserId: () => 3, canAccess: () => true },
      },
    ],
  });

  const fixture = TestBed.createComponent(SessionDetailComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;

  const removeButton = (name: string) =>
    el.querySelector<HTMLButtonElement>(`button[aria-label="Remove ${name} from the group"]`);

  /** The confirmation and the request both settle on microtasks. */
  const settle = async () => {
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
  };

  return {
    fixture,
    el,
    page: fixture.componentInstance,
    removeStudentFromGroup,
    ask,
    notify,
    removeButton,
    settle,
  };
}

describe('Taking a student off the group from the session page', () => {
  it('offers it to operations for every child on the roll', () => {
    const { removeButton } = render();

    expect(removeButton('Sara Ahmed')).not.toBeNull();
    expect(removeButton('Omar Ali')).not.toBeNull();
    expect(removeButton('Laila Mahmoud')).not.toBeNull();
  });

  it('does not offer it to the instructor who teaches the class', () => {
    const { removeButton, page } = render({ role: Role.Instructor });

    expect(page.canRemoveStudents()).toBe(false);
    expect(removeButton('Sara Ahmed')).toBeNull();
  });

  it('does not offer it on a class with no group, which has no membership to end', () => {
    const { removeButton, page } = render({ groupId: undefined });

    expect(page.canRemoveStudents()).toBe(false);
    expect(removeButton('Sara Ahmed')).toBeNull();
  });

  it('asks first, then takes them off the group and off the roll', async () => {
    const { removeButton, removeStudentFromGroup, ask, notify, page, settle } = render();

    removeButton('Omar Ali')!.click();
    await settle();

    expect(ask).toHaveBeenCalledTimes(1);
    expect(removeStudentFromGroup).toHaveBeenCalledWith(12, 22);
    expect(page.records().map((r) => r.studentId)).toEqual([21, 23]);
    expect(removeButton('Omar Ali')).toBeNull();
    expect(notify.showSuccess).toHaveBeenCalled();
  });

  it('keeps marks already typed for everybody else', async () => {
    const { removeButton, page, settle } = render();
    page.setStatus(page.records()[0], 'Present');
    page.setStatus(page.records()[2], 'Absent');

    removeButton('Omar Ali')!.click();
    await settle();

    expect(page.records().map((r) => [r.studentName, r.status])).toEqual([
      ['Sara Ahmed', 'Present'],
      ['Laila Mahmoud', 'Absent'],
    ]);
    // The register is still unsaved: removing one child must not look like a save.
    expect(page.hasUnsavedChanges()).toBe(true);
  });

  it('changes nothing when the question is answered no', async () => {
    const { removeButton, removeStudentFromGroup, page, notify, settle } = render({
      agree: false,
    });

    removeButton('Sara Ahmed')!.click();
    await settle();

    expect(removeStudentFromGroup).not.toHaveBeenCalled();
    expect(page.records()).toHaveLength(3);
    expect(notify.showSuccess).not.toHaveBeenCalled();
  });
});
