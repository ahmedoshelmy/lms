import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { Role } from '../../../core/interfaces/Role';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { AuthService } from '../../../core/services/auth.service';
import { LmsService } from '../../../core/services/lms.service';
import { OperationsService } from '../../../core/services/operations.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SessionDetailComponent } from './session-detail.component';
import { NOT_STARTED } from '../../../testing/check-in-test-data';

const SESSION = {
  id: 7,
  topic: 'Loops',
  groupName: 'Python L1 – Sat',
  instructorId: 3,
  instructorName: 'Mona',
  startsAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  endsAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
  durationMinutes: 90,
  status: 'Scheduled',
  attendances: [
    {
      id: 1,
      studentId: 21,
      studentName: 'Sara Ahmed',
      studentEmail: 'sara@example.com',
      status: 1,
    },
    { id: 2, studentId: 22, studentName: 'Omar Ali', studentEmail: 'omar@example.com', status: 2 },
  ],
} as unknown as ScheduleSession;

/**
 * Students can open a session page. They used to get the whole register --
 * every child's name, email and mark -- with the buttons to change it.
 */
describe('SessionDetailComponent for a student', () => {
  let role: Role;
  let userId: number;

  beforeEach(() => {
    role = Role.Student;
    userId = 21;

    TestBed.configureTestingModule({
      providers: [
        // Somewhere to go after a delete.
        provideRouter([{ path: 'schedule', children: [] }]),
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
            getSessionDetails: () => of(SESSION),
            getSessionTrials: () => of([]),
            getSessionSyllabus: () => of(null),
            getCheckIn: () => of(NOT_STARTED),
            getInstructors: () => of([]),
            // A class with no group lets operations change its roll here.
            getStudents: () => of([]),
            deleteSession: () => of({}),
          },
        },
        { provide: OperationsService, useValue: { registerSaved: () => undefined } },
        { provide: NotificationService, useValue: { showSuccess: () => undefined } },
        {
          provide: AuthService,
          useValue: { hasRole: (r: Role) => r === role, getUserId: () => userId },
        },
      ],
    });
  });

  function render() {
    const fixture = TestBed.createComponent(SessionDetailComponent);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('shows a student their own mark and nobody else', () => {
    const text = render();

    expect(text).toContain('Your attendance');
    expect(text).toContain('Present');
    expect(text).not.toContain('Omar Ali');
    expect(text).not.toContain('omar@example.com');
    expect(text).not.toContain('Save Attendance');
  });

  it('says which class of the level this is, not how far the group has got', () => {
    TestBed.inject(LmsService).getSessionDetails = () =>
      of({
        ...SESSION,
        type: 'GroupSession',
        groupCourseId: 1166,
        courseTitle: 'Flutter Level 2',
        sessionNumber: 3,
        currentSessionNumber: 13,
        totalSessions: 12,
      } as ScheduleSession);

    const text = render();

    expect(text).toContain('Level 2 · Session 3 of 12');
    expect(text).toContain('25% complete');
    expect(text).not.toContain('Session 13');
  });

  it('still shows the instructor the whole register', () => {
    role = Role.Instructor;
    userId = 3;

    const text = render();

    expect(text).toContain('Sara Ahmed');
    expect(text).toContain('Omar Ali');
    expect(text).toContain('Save Attendance');
  });

  it('counts marks typed into the register and not saved as unsaved work', () => {
    role = Role.Instructor;
    userId = 3;
    const fixture = TestBed.createComponent(SessionDetailComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;

    expect(page.hasUnsavedChanges()).toBe(false);

    page.setStatus(page.records()[1], 'Late');

    expect(page.hasUnsavedChanges()).toBe(true);
  });

  it('does not count marks on a class that has just been deleted as unsaved', () => {
    role = Role.Admin;
    userId = 1;
    const fixture = TestBed.createComponent(SessionDetailComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.setStatus(page.records()[1], 'Late');

    page.confirmDeleteSession();

    // Otherwise the way out asks "Leave without saving?" about a class that is gone.
    expect(page.hasUnsavedChanges()).toBe(false);
  });
});
