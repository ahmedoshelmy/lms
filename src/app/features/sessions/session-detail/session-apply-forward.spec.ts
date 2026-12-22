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

const DAY = 24 * 60 * 60 * 1000;

function render() {
  const applySessionForward = vi.fn(() => of({} as ScheduleSession));
  const startsAt = new Date(Date.now() + DAY);
  startsAt.setHours(19, 30, 0, 0);

  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { paramMap: convertToParamMap({ id: '7900' }) },
          paramMap: of(convertToParamMap({ id: '7900' })),
        },
      },
      {
        provide: LmsService,
        useValue: {
          getSessionDetails: () =>
            of({
              id: 7900,
              topic: 'Session 2',
              groupId: 40,
              instructorId: 66,
              startsAt: startsAt.toISOString(),
              endsAt: new Date(startsAt.getTime() + 90 * 60 * 1000).toISOString(),
              durationMinutes: 90,
              status: 'Scheduled',
              attendances: [],
            } as unknown as ScheduleSession),
          getSessionTrials: () => of([]),
          getSessionSyllabus: () => of(null),
          getCheckIn: () => of(NOT_STARTED),
          getInstructors: () => of([]),
          getStudents: () => of([]),
          applySessionForward,
        },
      },
      { provide: OperationsService, useValue: { registerSaved: () => undefined } },
      { provide: NotificationService, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
      { provide: ConfirmService, useValue: { ask: vi.fn(() => Promise.resolve(true)) } },
      {
        provide: AuthService,
        useValue: {
          hasRole: (r: Role) => r === Role.Admin,
          getUserId: () => 1,
          canAccess: () => true,
        },
      },
    ],
  });

  const fixture = TestBed.createComponent(SessionDetailComponent);
  fixture.detectChanges();
  return { page: fixture.componentInstance, applySessionForward };
}

/**
 * Operations move a class "and every class after it" taking that to move the
 * group. The box that moves the group's weekly slot too was off, and was sent
 * under a name the server never read, so the slot kept the old time and the
 * next course came back at it (PY-099, 15 December 2026).
 */
describe('Applying a time change to every remaining class', () => {
  it("moves the group's weekly time too unless told not to", () => {
    const { page, applySessionForward } = render();

    page.startEditing();
    page.editStartTime.set('18:00');
    page.editEndTime.set('19:30');
    page.applyForwardToRemaining.set(true);
    page.saveSessionChanges();

    expect(applySessionForward).toHaveBeenCalledWith(
      7900,
      expect.objectContaining({ updateGroupSchedule: true })
    );
  });

  it('leaves the weekly time alone when the box is cleared', () => {
    const { page, applySessionForward } = render();

    page.startEditing();
    page.applyForwardToRemaining.set(true);
    page.moveWeeklySlot.set(false);
    page.saveSessionChanges();

    expect(applySessionForward).toHaveBeenCalledWith(
      7900,
      expect.objectContaining({ updateGroupSchedule: false })
    );
  });
});
