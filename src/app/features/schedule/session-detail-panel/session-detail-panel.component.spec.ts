import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { User } from '../../../core/interfaces/User';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { AuthService } from '../../../core/services/auth.service';
import { LmsService } from '../../../core/services/lms.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SessionDetailPanelComponent } from './session-detail-panel.component';

const SESSION = {
  id: 7,
  topic: 'Loops',
  instructorId: 3,
  instructorName: 'Original Instructor',
  startsAt: '2026-11-24T16:00:00Z',
  endsAt: '2026-11-24T17:30:00Z',
  durationMinutes: 90,
  location: 'Room 1',
  status: 'Scheduled',
} as ScheduleSession;

/**
 * A change the server refuses must not look like a change that was made. The
 * panel used to emit the edit anyway and say "updated locally (server sync
 * pending)", and nothing ever synced.
 */
describe('SessionDetailPanelComponent saving', () => {
  let lms: { updateSession: ReturnType<typeof vi.fn>; getInstructors: () => unknown };
  let notify: { showSuccess: ReturnType<typeof vi.fn>; showError: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    lms = { updateSession: vi.fn(), getInstructors: () => of([]) };
    notify = { showSuccess: vi.fn(), showError: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: lms },
        { provide: NotificationService, useValue: notify },
        {
          provide: AuthService,
          useValue: { hasRole: () => true, getUserId: () => 1, canAccess: () => true },
        },
      ],
    });
  });

  function createPanel() {
    const fixture = TestBed.createComponent(SessionDetailPanelComponent);
    fixture.componentRef.setInput('session', SESSION);
    const panel = fixture.componentInstance;
    const emitted: ScheduleSession[] = [];
    panel.sessionUpdated.subscribe((s) => emitted.push(s));
    return { panel, emitted };
  }

  it('reports nothing as saved when the server refuses', () => {
    lms.updateSession.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400, statusText: 'Bad Request' }))
    );
    const { panel, emitted } = createPanel();
    panel.editStatus.set('Completed');

    panel.executeSave();

    expect(emitted).toEqual([]);
    expect(notify.showSuccess).not.toHaveBeenCalled();
    expect(panel.saving()).toBe(false);
  });

  it('passes the saved session on when the server accepts', () => {
    lms.updateSession.mockReturnValue(of({ ...SESSION, status: 'Completed' }));
    const { panel, emitted } = createPanel();
    panel.editStatus.set('Completed');

    panel.executeSave();

    expect(emitted.length).toBe(1);
    expect(emitted[0].status).toBe('Completed');
    expect(notify.showSuccess).toHaveBeenCalledTimes(1);
  });

  it('sends a cancellation to the cancel dialog instead of saving it', () => {
    const { panel, emitted } = createPanel();
    panel.editStatus.set('Cancelled');

    panel.saveChanges();

    expect(lms.updateSession).not.toHaveBeenCalled();
    expect(panel.showCancelDialog()).toBe(true);
    expect(emitted).toEqual([]);
  });
});

/**
 * A class called off that went ahead after all.
 *
 * The way back used to be a ghost "Undo" button beside a solid red "Cancel
 * this class", in a box whose words were about cancelling -- the same box
 * shown when somebody is about to cancel a live class. These pin down that
 * the two states are now told apart, and that the way back sends the status
 * the register needs.
 */
describe('putting a cancelled class back on', () => {
  const CANCELLED = { ...SESSION, status: 'Cancelled' } as ScheduleSession;

  let lms: { updateSession: ReturnType<typeof vi.fn>; getInstructors: () => unknown };
  let notify: { showSuccess: ReturnType<typeof vi.fn>; showError: ReturnType<typeof vi.fn> };
  let answer: boolean;
  let asked: number;

  beforeEach(() => {
    lms = { updateSession: vi.fn().mockReturnValue(of(CANCELLED)), getInstructors: () => of([]) };
    notify = { showSuccess: vi.fn(), showError: vi.fn() };
    answer = true;
    asked = 0;

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: lms },
        { provide: NotificationService, useValue: notify },
        {
          provide: AuthService,
          useValue: { hasRole: () => true, getUserId: () => 1, canAccess: () => true },
        },
        {
          provide: ConfirmService,
          useValue: {
            ask: () => {
              asked++;
              return Promise.resolve(answer);
            },
          },
        },
      ],
    });
  });

  function panelFor(session: ScheduleSession) {
    const fixture = TestBed.createComponent(SessionDetailPanelComponent);
    fixture.componentRef.setInput('session', session);
    const panel = fixture.componentInstance;
    const emitted: ScheduleSession[] = [];
    panel.sessionUpdated.subscribe((s) => emitted.push(s));
    return { panel, emitted };
  }

  it('tells a cancelled class apart from one about to be cancelled', () => {
    // Same field, same signal before: editStatus said "Cancelled" either way.
    const live = panelFor(SESSION).panel;
    live.toggleCancelStatus();
    expect(live.isCancelled()).toBe(true);
    expect(live.wasCancelled()).toBe(false);

    expect(panelFor(CANCELLED).panel.wasCancelled()).toBe(true);
  });

  it('sends Scheduled, so taking the register is what completes the class', async () => {
    // SessionStatus.Scheduled. The server only moves a Scheduled class to
    // Completed when the register is taken, so restoring to Completed here
    // would leave the register shut and the course progress untouched.
    const { panel, emitted } = panelFor(CANCELLED);

    await panel.restoreSession();

    expect(lms.updateSession).toHaveBeenCalledWith(7, expect.objectContaining({ status: 1 }));
    expect(emitted.map((s) => s.status)).toEqual(['Scheduled']);
    expect(notify.showSuccess).toHaveBeenCalled();
  });

  it('asks first, and does nothing if the answer is no', async () => {
    answer = false;
    const { panel, emitted } = panelFor(CANCELLED);

    await panel.restoreSession();

    expect(asked).toBe(1);
    expect(lms.updateSession).not.toHaveBeenCalled();
    expect(emitted).toEqual([]);
  });

  it('will not put back a class that was never cancelled', async () => {
    const { panel } = panelFor(SESSION);

    await panel.restoreSession();

    expect(asked).toBe(0);
    expect(lms.updateSession).not.toHaveBeenCalled();
  });
});

describe('editing a class in the panel', () => {
  it('keeps what was typed when the instructor list arrives', () => {
    const instructors = new Subject<User[]>();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: { getInstructors: () => instructors } },
        { provide: NotificationService, useValue: {} },
        {
          provide: AuthService,
          useValue: { hasRole: () => true, getUserId: () => 1, canAccess: () => true },
        },
      ],
    });
    const fixture = TestBed.createComponent(SessionDetailPanelComponent);
    fixture.componentRef.setInput('session', SESSION);
    TestBed.tick();
    const panel = fixture.componentInstance;

    panel.editStatus.set('Completed');
    panel.editStartTime.set('18:00');
    instructors.next([{ id: 3, name: 'Mona', email: 'm@x.test', role: 2 } as User]);
    TestBed.tick();

    expect(panel.editStatus()).toBe('Completed');
    expect(panel.editStartTime()).toBe('18:00');
  });

  it("links to the class's own page to take the register", async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: { getInstructors: () => of([]) } },
        { provide: NotificationService, useValue: {} },
        {
          provide: AuthService,
          useValue: { hasRole: () => true, getUserId: () => 1, canAccess: () => true },
        },
      ],
    });
    const fixture = TestBed.createComponent(SessionDetailPanelComponent);
    fixture.componentRef.setInput('session', SESSION);
    fixture.detectChanges();
    await fixture.whenStable();

    const link = Array.from(document.querySelectorAll<HTMLAnchorElement>('a')).find((a) =>
      a.textContent?.includes('Take / View Attendance')
    );
    expect(link?.getAttribute('href')).toBe('/sessions/7');
  });
});

describe('deleting a taught class from the panel', () => {
  it('keeps the class on the timetable when the server refuses, and closes the question', () => {
    const deleteSession = vi.fn(() =>
      throwError(
        () => new HttpErrorResponse({ status: 409, error: { message: 'This class was taught.' } })
      )
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: { getInstructors: () => of([]), deleteSession } },
        { provide: NotificationService, useValue: { showSuccess: vi.fn(), showWarn: vi.fn() } },
        {
          provide: AuthService,
          useValue: { hasRole: () => true, getUserId: () => 1, canAccess: () => true },
        },
      ],
    });
    const fixture = TestBed.createComponent(SessionDetailPanelComponent);
    fixture.componentRef.setInput('session', SESSION);
    const panel = fixture.componentInstance;
    const deleted: number[] = [];
    const closed: unknown[] = [];
    panel.sessionDeleted.subscribe((id) => deleted.push(id));
    panel.closed.subscribe((v) => closed.push(v));

    panel.showDeleteConfirmModal.set(true);
    panel.confirmDelete();

    expect(deleteSession).toHaveBeenCalledWith(7);
    expect(deleted).toEqual([]);
    expect(closed).toEqual([]);
    expect(panel.showDeleteConfirmModal()).toBe(false);
  });
});
