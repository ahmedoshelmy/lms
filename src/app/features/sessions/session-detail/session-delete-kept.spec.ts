import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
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

function render(deleteAnswer: { message?: string } | undefined) {
  const deleteSession = vi.fn(() => of(deleteAnswer as { message?: string }));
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
          getSessionDetails: () =>
            of({
              id: 7,
              topic: 'python-094',
              groupId: undefined,
              instructorId: 3,
              startsAt: new Date(Date.now() - 2 * HOUR).toISOString(),
              endsAt: new Date(Date.now() - 0.5 * HOUR).toISOString(),
              durationMinutes: 90,
              status: 'Scheduled',
              attendances: [{ id: 1, studentId: 21, studentName: 'Yehia', status: 'Present' }],
            } as unknown as ScheduleSession),
          getSessionTrials: () => of([]),
          getSessionSyllabus: () => of(null),
          getCheckIn: () => of(NOT_STARTED),
          getInstructors: () => of([]),
          getStudents: () => of([]),
          saveBulkAttendance: vi.fn(() => of({})),
          deleteSession,
        },
      },
      { provide: OperationsService, useValue: { registerSaved: () => undefined } },
      { provide: NotificationService, useValue: notify },
      { provide: ConfirmService, useValue: { ask: vi.fn(() => Promise.resolve(true)) } },
      {
        provide: AuthService,
        useValue: {
          hasRole: (r: Role) => r === Role.Admin,
          getUserId: () => 3,
          canAccess: () => true,
        },
      },
    ],
  });

  const fixture = TestBed.createComponent(SessionDetailComponent);
  fixture.detectChanges();
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  return { fixture, page: fixture.componentInstance, notify, navigate, deleteSession };
}

/**
 * The server does not always delete. A class whose register has been taken is
 * kept and called off instead, and says so. The page used to treat that as a
 * delete, leave for the timetable, and so hide a class that is still there --
 * which is how the same recap was "deleted" twice on 14 December.
 */
describe('Deleting a class the server decides to keep', () => {
  it('stays on the page and says the class was called off', async () => {
    const { page, notify, navigate, fixture } = render({
      message: 'Session has attendance records and was cancelled instead of deleted.',
    });

    page.confirmDeleteSession();
    await Promise.resolve();
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
    expect(notify.showSuccess).not.toHaveBeenCalled();
    expect(notify.showWarn).toHaveBeenCalledOnce();
    expect(notify.showWarn.mock.calls[0][0]).toContain('called off');
    expect(page.session()?.status).toBe('Cancelled');
  });

  it('still leaves for the timetable when the class really is gone', async () => {
    const { page, notify, navigate, fixture } = render(undefined);

    page.confirmDeleteSession();
    await Promise.resolve();
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledWith(['/schedule']);
    expect(notify.showSuccess).toHaveBeenCalledOnce();
    expect(notify.showWarn).not.toHaveBeenCalled();
  });
});
