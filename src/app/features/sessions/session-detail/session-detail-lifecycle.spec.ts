import { Component } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  ParamMap,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../../core/interfaces/Role';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { LmsService } from '../../../core/services/lms.service';
import { NotificationService } from '../../../core/services/notification.service';
import { OperationsService } from '../../../core/services/operations.service';
import { SessionDetailComponent } from './session-detail.component';
import { NOT_STARTED } from '../../../testing/check-in-test-data';

@Component({ template: '' })
class Blank {}

function session(id: number, topic = 'Loops'): ScheduleSession {
  return {
    id,
    topic,
    groupId: 12,
    groupName: 'Python L1 – Sat',
    instructorId: 3,
    startsAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    durationMinutes: 90,
    status: 'Scheduled',
    attendances: [
      { id: 1, studentId: 21, studentName: 'Sara Ahmed', status: null },
      { id: 2, studentId: 22, studentName: 'Omar Ali', status: null },
    ],
  } as unknown as ScheduleSession;
}

function render(load: (id: number) => Observable<ScheduleSession | null>) {
  const params = new BehaviorSubject<ParamMap>(convertToParamMap({ id: '7' }));
  const getSessionDetails = vi.fn(load);
  const registerSaved = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'schedule', component: Blank }]),
      { provide: ActivatedRoute, useValue: { paramMap: params } },
      {
        provide: LmsService,
        useValue: {
          getSessionDetails,
          getSessionTrials: () => of([]),
          getSessionSyllabus: () => of(null),
          getCheckIn: () => of(NOT_STARTED),
          getInstructors: () => of([]),
          saveBulkAttendance: () => of({}),
          removeStudentFromGroup: () => of({}),
        },
      },
      { provide: OperationsService, useValue: { registerSaved } },
      {
        provide: NotificationService,
        useValue: { showSuccess: vi.fn(), showWarn: vi.fn(), showError: vi.fn() },
      },
      { provide: ConfirmService, useValue: { ask: () => Promise.resolve(true) } },
      {
        provide: AuthService,
        useValue: { hasRole: (r: Role) => r === Role.Admin, getUserId: () => 1 },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SessionDetailComponent);
  fixture.detectChanges();
  return {
    fixture,
    page: fixture.componentInstance,
    el: fixture.nativeElement as HTMLElement,
    params,
    getSessionDetails,
    registerSaved,
    navigate,
  };
}

describe('The session page', () => {
  it('follows the address to another class instead of showing the first one', () => {
    const { page, params, getSessionDetails } = render((id) => of(session(id, `Class ${id}`)));
    expect(page.session()?.id).toBe(7);

    params.next(convertToParamMap({ id: '8' }));

    expect(getSessionDetails).toHaveBeenLastCalledWith(8);
    expect(page.session()?.topic).toBe('Class 8');
  });

  it('says a class could not be loaded, and stays to try again', () => {
    let fail = true;
    const { fixture, page, el, navigate, getSessionDetails } = render((id) =>
      fail ? throwError(() => new Error('down')) : of(session(id))
    );
    fixture.detectChanges();

    expect(el.querySelector('app-load-error')).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();

    fail = false;
    page.retryLoad();
    fixture.detectChanges();

    expect(getSessionDetails).toHaveBeenCalledTimes(2);
    expect(page.session()?.id).toBe(7);
    expect(el.querySelector('app-load-error')).toBeNull();
  });

  it('resets to the register as last saved, not as first loaded', () => {
    const { page, registerSaved } = render((id) => of(session(id)));
    page.bulkSetStatus('Present');
    page.saveAttendance();
    expect(registerSaved).toHaveBeenCalled();

    page.setStatus(page.records()[0], 'Absent');
    page.resetChanges();

    expect(page.records().map((r) => r.status)).toEqual(['Present', 'Present']);
    expect(page.hasUnsavedChanges()).toBe(false);
  });

  it('does not bring back a child taken off the group on reset', async () => {
    const { page } = render((id) => of(session(id)));

    await page.removeStudentFromGroup(page.records()[1]);
    page.resetChanges();

    expect(page.records().map((r) => r.studentId)).toEqual([21]);
  });
});

describe('When the register opens', () => {
  const startingIn = (minutes: number) => (id: number) =>
    of({
      ...session(id),
      startsAt: new Date(Date.now() + minutes * 60_000).toISOString(),
    } as ScheduleSession);

  it('is open for a class starting in twenty minutes, as the server allows', () => {
    const { page } = render(startingIn(20));

    expect(page.isUpcoming()).toBe(false);
    expect(page.isAttendanceDisabled()).toBe(false);
  });

  it('is closed for a class later today, which the server would refuse', () => {
    const { page, el, fixture } = render(startingIn(120));
    fixture.detectChanges();

    expect(page.isAttendanceDisabled()).toBe(true);
    expect(el.textContent).toContain('The register opens 30 minutes before the class');
  });
});

describe('Deleting a taught class', () => {
  it('stays on the class when the server refuses, and closes the question', () => {
    const { page, navigate } = render((id) => of(session(id)));
    const deleteSession = vi.fn(() =>
      throwError(
        () => new HttpErrorResponse({ status: 409, error: { message: 'This class was taught.' } })
      )
    );
    Object.assign(TestBed.inject(LmsService), { deleteSession });

    page.confirmDeleteSession();

    expect(deleteSession).toHaveBeenCalledWith(7);
    expect(navigate).not.toHaveBeenCalled();
    expect(page.deleting()).toBe(false);
    expect(page.session()?.status).toBe('Scheduled');
  });
});
