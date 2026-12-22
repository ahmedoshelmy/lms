import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../../core/interfaces/Role';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { User } from '../../../core/interfaces/User';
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

const STUDENTS = [
  { id: 21, name: 'Sara Ahmed', email: 'sara@example.com' },
  { id: 22, name: 'Omar Ali', email: 'omar@example.com' },
  { id: 31, name: 'Hana Fouad', email: 'hana@example.com' },
] as unknown as User[];

/**
 * A recap in two days' time. Two children are on it and neither is marked,
 * which is what Pending means: on the roll, nobody has said whether they came.
 */
function session(
  opts: { groupId?: number; marked?: boolean; past?: boolean } = {}
): ScheduleSession {
  // Upcoming by default. A register can only be typed into once the class has
  // happened, so the test about keeping typed marks asks for a past one.
  const offset = opts.past ? -2 * HOUR : 48 * HOUR;
  return {
    id: 7,
    topic: 'Recap - loops',
    groupId: opts.groupId,
    groupName: 'Standalone',
    instructorId: 3,
    instructorName: 'Mona',
    startsAt: new Date(Date.now() + offset).toISOString(),
    endsAt: new Date(Date.now() + offset + 1.5 * HOUR).toISOString(),
    durationMinutes: 90,
    status: 'Scheduled',
    attendances: [
      { id: 1, studentId: 21, studentName: 'Sara Ahmed', status: 'Pending' },
      {
        id: 2,
        studentId: 22,
        studentName: 'Omar Ali',
        status: opts.marked ? 'Present' : 'Pending',
      },
    ],
  } as unknown as ScheduleSession;
}

function render(
  opts: { role?: Role; groupId?: number; marked?: boolean; agree?: boolean; past?: boolean } = {}
) {
  const role = opts.role ?? Role.Admin;

  const getStudents = vi.fn(() => of(STUDENTS));
  const addSessionStudents = vi.fn<(sessionId: number, studentIds: number[]) => unknown>(() =>
    of({
      ...session(opts),
      attendances: [
        ...(session(opts).attendances ?? []),
        { id: 3, studentId: 31, studentName: 'Hana Fouad', status: 'Pending' },
      ],
    })
  );
  const removeSessionStudent = vi.fn<(sessionId: number, studentId: number) => unknown>(() =>
    of({
      ...session(opts),
      attendances: (session(opts).attendances ?? []).filter((a) => a.studentId !== 21),
    })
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
          getSessionDetails: () => of(session(opts)),
          getSessionTrials: () => of([]),
          getSessionSyllabus: () => of(null),
          getCheckIn: () => of(NOT_STARTED),
          getInstructors: () => of([]),
          getStudents,
          saveBulkAttendance: vi.fn(() => of({})),
          removeStudentFromGroup: vi.fn(() => of({})),
          addSessionStudents,
          removeSessionStudent,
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

  const settle = async () => {
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
  };

  return {
    fixture,
    el,
    page: fixture.componentInstance,
    addSessionStudents,
    removeSessionStudent,
    getStudents,
    ask,
    notify,
    settle,
    rollBar: () => el.querySelector('.roll-bar'),
    removeButton: (name: string) =>
      el.querySelector<HTMLButtonElement>(`button[aria-label="Remove ${name} from this class"]`),
  };
}

describe('The roll of a class that keeps its own', () => {
  it('is offered to operations on a class with no group', () => {
    const { page, rollBar, removeButton } = render();

    expect(page.keepsOwnRoll()).toBe(true);
    expect(page.canEditRoll()).toBe(true);
    expect(rollBar()).not.toBeNull();
    expect(removeButton('Sara Ahmed')).not.toBeNull();
  });

  it('is not offered on a class that belongs to a group, which reads its roll from there', () => {
    const { page, rollBar, removeButton } = render({ groupId: 12 });

    expect(page.keepsOwnRoll()).toBe(false);
    expect(rollBar()).toBeNull();
    expect(removeButton('Sara Ahmed')).toBeNull();
  });

  it('is not offered to an instructor', () => {
    const { page, rollBar } = render({ role: Role.Instructor });

    expect(page.canEditRoll()).toBe(false);
    expect(rollBar()).toBeNull();
  });

  it('tells the picker who is already on the class, so it does not offer them', () => {
    const { page } = render();

    expect(page.rollStudentIds()).toEqual([21, 22]);
  });

  it('has the list ready, and asks for it only once', () => {
    const { page, getStudents } = render();

    // Fetched when the page loads, so the picker opens with the list in it.
    expect(getStudents).toHaveBeenCalledOnce();

    page.openRollPicker();
    page.showRollPicker.set(false);
    page.openRollPicker();

    expect(getStudents).toHaveBeenCalledOnce();
    expect(page.showRollPicker()).toBe(true);
  });

  it('adds a child, and says they go on unmarked', async () => {
    const { page, addSessionStudents, notify, settle } = render();

    page.openRollPicker();
    page.addStudentsToSession([31]);
    await settle();

    expect(addSessionStudents).toHaveBeenCalledWith(7, [31]);
    expect(page.records().map((r) => r.studentId)).toEqual([21, 22, 31]);
    expect(page.records().find((r) => r.studentId === 31)?.status).toBe('Pending');
    expect(notify.showSuccess).toHaveBeenCalled();
    expect(page.showRollPicker()).toBe(false);
  });

  it('adds several in one request', async () => {
    const { page, addSessionStudents, settle } = render();

    page.addStudentsToSession([31, 32]);
    await settle();

    expect(addSessionStudents).toHaveBeenCalledOnce();
    expect(addSessionStudents).toHaveBeenCalledWith(7, [31, 32]);
  });

  it('keeps marks typed but not yet saved when somebody is added', async () => {
    // A recap taught this morning, half marked, and a child who turned up is
    // added while it is open. Rebuilding the roster wholesale used to lose the
    // marks already typed.
    const { page, settle } = render({ past: true });

    const sara = page.records()[0];
    page.setStatus(sara, 'Present');
    expect(page.hasUnsavedChanges()).toBe(true);

    page.addStudentsToSession([31]);
    await settle();

    expect(page.records().find((r) => r.studentId === 21)?.status).toBe('Present');
    expect(page.hasUnsavedChanges()).toBe(true);
  });

  it('asks before taking an unmarked child off, then drops the row', async () => {
    const { page, ask, removeSessionStudent, settle } = render();

    await page.removeStudentFromSession(page.records()[0]);
    await settle();

    expect(ask).toHaveBeenCalled();
    expect(removeSessionStudent).toHaveBeenCalledWith(7, 21);
    expect(page.records().map((r) => r.studentId)).toEqual([22]);
  });

  it('does nothing when the answer is no', async () => {
    const { page, removeSessionStudent, settle } = render({ agree: false });

    await page.removeStudentFromSession(page.records()[0]);
    await settle();

    expect(removeSessionStudent).not.toHaveBeenCalled();
    expect(page.records()).toHaveLength(2);
  });

  it('refuses to take a marked child off, and says why without asking', async () => {
    // The mark says whether a child was in a room on a day and is kept nowhere
    // else. The server refuses it too; saying so here saves a round trip.
    const { page, ask, removeSessionStudent, notify, settle } = render({ marked: true });

    const omar = page.records().find((r) => r.studentId === 22)!;
    expect(omar.status).toBe('Present');

    await page.removeStudentFromSession(omar);
    await settle();

    expect(ask).not.toHaveBeenCalled();
    expect(removeSessionStudent).not.toHaveBeenCalled();
    expect(notify.showError).toHaveBeenCalled();
    expect(page.records()).toHaveLength(2);
  });

  it('leaves the roll alone when the server refuses', async () => {
    const { page, settle, fixture } = render();
    const lms = TestBed.inject(LmsService) as unknown as {
      removeSessionStudent: ReturnType<typeof vi.fn>;
    };
    lms.removeSessionStudent = vi.fn(() => throwError(() => new Error('nope')));
    fixture.detectChanges();

    await page.removeStudentFromSession(page.records()[0]);
    await settle();

    expect(page.records()).toHaveLength(2);
    expect(page.removingFromRoll()).toBeNull();
  });
});
