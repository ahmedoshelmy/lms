import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { LmsService } from '../../../core/services/lms.service';
import { StudentHomeComponent } from './student-home.component';
import { Role } from '../../../core/interfaces/Role';

describe('StudentHomeComponent when a load fails', () => {
  function render(lms: Record<string, unknown>) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: lms },
        {
          provide: AuthService,
          useValue: { getUserId: () => 4, currentUser: () => null, isLoggedIn: () => true },
        },
      ],
    });
    const fixture = TestBed.createComponent(StudentHomeComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('offers to load the record again', () => {
    const getMyStudentRecord = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(of({ id: 4, name: 'Laila', groups: [] }));
    const { fixture, el } = render({
      getMyStudentRecord,
      getStudentSessionSummaries: () => of([]),
    });

    expect(el.textContent).toContain('Your record could not be loaded');
    el.querySelector<HTMLButtonElement>('.load-error__retry')!.click();
    fixture.detectChanges();

    expect(getMyStudentRecord).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('You are not in a group yet');
  });

  it('says the last class could not be loaded, rather than leaving it off', () => {
    const { el } = render({
      getMyStudentRecord: () => of({ id: 4, name: 'Laila', groups: [] }),
      getStudentSessionSummaries: () => throwError(() => new Error('down')),
    });

    expect(el.textContent).toContain('Your last class could not be loaded');
  });
});

describe('StudentHomeComponent for a family', () => {
  function render(lms: Record<string, unknown>) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LmsService,
          useValue: {
            getMyStudentRecord: () => of({ id: 4, name: 'Laila', groupHistory: [] }),
            getStudentSessionSummaries: () => of([]),
            getMyCertificates: () => of([]),
            ...lms,
          },
        },
        {
          provide: AuthService,
          useValue: {
            getUserId: () => 4,
            currentUser: () => ({ id: 4, name: 'Laila', role: Role.Student }),
            isLoggedIn: () => true,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(StudentHomeComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement };
  }

  it('shows the newest released report', () => {
    const { el } = render({
      getMyReports: () =>
        of([{ id: 3, month: '2026-11-01', groupName: 'PY-104', releasedAt: '2026-12-02' }]),
    });

    expect(el.textContent).toContain('November 2026');
    expect(el.querySelector('a[href="/my-reports"]')).not.toBeNull();
  });

  function withNextClass(movedFrom: string | null) {
    return render({
      getMyReports: () => of([]),
      getMyStudentRecord: () =>
        of({
          id: 4,
          name: 'Laila',
          groupHistory: [],
          upcomingSessions: [
            {
              sessionId: 9,
              startsAt: '2027-01-04T17:00:00',
              movedFrom,
              courseTitle: 'Python Level 1',
              location: 'Room 1',
              instructorName: 'Mona',
            },
          ],
        }),
    }).el.querySelector('.next')!.textContent!;
  }

  it('says when the next class was moved, with the day and time it had', () => {
    expect(withNextClass('2027-01-02T15:00:00')).toMatch(/Moved from Saturday, January 2, 15:00/);
  });

  it('says nothing about a class that was not moved', () => {
    expect(withNextClass(null)).not.toContain('Moved');
  });

  it('claims nothing about reports when they could not be loaded', () => {
    const { el } = render({ getMyReports: () => throwError(() => new Error('down')) });

    expect(el.textContent).not.toContain('No report yet');
    expect(el.textContent).not.toContain('Monthly report');
  });
});
