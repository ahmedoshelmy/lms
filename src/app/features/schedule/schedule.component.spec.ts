import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../core/interfaces/Role';
import { ScheduleSession } from '../../core/interfaces/ScheduleSession';
import { AuthService } from '../../core/services/auth.service';
import { LmsService } from '../../core/services/lms.service';
import { NotificationService } from '../../core/services/notification.service';
import { ScheduleComponent } from './schedule.component';

function setUp(
  role: Role,
  overrides: Partial<Record<string, (...args: never[]) => unknown>> = {},
  queryParams: Record<string, string> = {}
) {
  const lms = {
    getInstructors: vi.fn(() => of([{ id: 3, name: 'Mona', role: 'Instructor' }])),
    getInstructorAvailability: vi.fn(() => of([])),
    getTimeOff: vi.fn<(id?: number, from?: string, to?: string) => unknown>(() => of([])),
    getSchedule: vi.fn<
      (from?: Date, to?: Date, groupId?: number, instructorId?: number) => unknown
    >(() => of([] as ScheduleSession[])),
    getSessionDetails: vi.fn(() => of(null)),
    ...overrides,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParams } } },
      { provide: LmsService, useValue: lms },
      { provide: NotificationService, useValue: { showError: vi.fn() } },
      {
        provide: AuthService,
        useValue: { hasRole: (r: Role) => r === role, getUserId: () => 7 },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const page = TestBed.createComponent(ScheduleComponent).componentInstance;
  return { page, lms, navigate };
}

describe('ScheduleComponent', () => {
  it('treats a failed instructor list as a failure, not as "no instructors"', () => {
    const { page } = setUp(Role.Admin, {
      getInstructors: () => throwError(() => new Error('down')),
    });

    page.ngOnInit();

    expect(page.loading()).toBe(false);
    expect(page.loadFailed()).toBe(true);
  });

  it('does not ask for the instructor list, or anyone else, for a student', () => {
    const { page, lms } = setUp(Role.Student);

    page.ngOnInit();

    expect(lms.getInstructors).not.toHaveBeenCalled();
    expect(lms.getSchedule).toHaveBeenCalledTimes(1);
    // The server scopes a student to their own classes; no instructorId.
    expect(lms.getSchedule.mock.calls[0][3]).toBeUndefined();
  });

  it("sends no instructorId for an instructor's own week", () => {
    const { page, lms } = setUp(Role.Instructor);

    page.ngOnInit();

    expect(lms.getSchedule.mock.calls[0][3]).toBeUndefined();
  });

  it("sends instructorId only for an admin's chosen instructor", () => {
    const { page, lms } = setUp(Role.Admin);
    page.ngOnInit();
    expect(lms.getSchedule.mock.calls.at(-1)![3]).toBeUndefined();

    page.selectedInstructorId.set(3);
    page.loadSchedule();

    expect(lms.getSchedule.mock.calls.at(-1)![3]).toBe(3);
  });

  it('opens the class a link asked for once, and takes it off the address', () => {
    const session = { id: 41, startsAt: new Date().toISOString() } as ScheduleSession;
    const { page, navigate } = setUp(
      Role.Admin,
      { getSchedule: () => of([session]) },
      { sessionId: '41' }
    );
    page.ngOnInit();
    expect(page.selectedSession()?.id).toBe(41);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { sessionId: null, id: null }, replaceUrl: true })
    );

    page.onPanelClosed();
    page.nextDate();
    page.previousDate();

    expect(page.selectedSession()).toBeNull();
  });

  it('asks for the time off in the week on screen, each time the week moves', () => {
    const { page, lms } = setUp(Role.Admin);
    page.ngOnInit();
    const firstFrom = lms.getTimeOff.mock.calls.at(-1)![1] as string;

    page.nextDate();

    const nextFrom = lms.getTimeOff.mock.calls.at(-1)![1] as string;
    const nextTo = lms.getTimeOff.mock.calls.at(-1)![2] as string;
    expect(nextFrom > firstFrom).toBe(true);
    const days = (Date.parse(nextTo) - Date.parse(nextFrom)) / 86_400_000;
    expect(days).toBe(6);
  });

  it('says the availability views could not be loaded, rather than showing nobody free', () => {
    const { page } = setUp(Role.Admin, {
      getInstructorAvailability: () => throwError(() => new Error('down')),
    });
    page.ngOnInit();
    expect(page.loadFailed()).toBe(false);

    page.viewMode.set('daily-availability');

    expect(page.loadFailed()).toBe(true);
  });
});
