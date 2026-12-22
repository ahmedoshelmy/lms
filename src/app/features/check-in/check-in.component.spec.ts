import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../core/interfaces/Role';
import { ScheduleSession } from '../../core/interfaces/ScheduleSession';
import { AuthService } from '../../core/services/auth.service';
import { LmsService } from '../../core/services/lms.service';
import { LocationService } from '../../core/services/location.service';
import { NOT_STARTED } from '../../testing/check-in-test-data';
import { CheckInComponent } from './check-in.component';

const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const lesson = (id: number, startsIn: number, status = 'Scheduled') =>
  ({
    id,
    startsAt: at(startsIn),
    endsAt: at(startsIn + 90),
    status,
    instructorId: 5,
    groupName: 'PY-104',
    courseTitle: 'Python',
    topic: 'Loops',
  }) as unknown as ScheduleSession;

function render(sessions: ScheduleSession[], fragment: string | null = null) {
  const startClass = vi.fn(() => of({ ...NOT_STARTED, startedAt: at(0), startConfirmed: true }));
  const replaceState = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
      { provide: Location, useValue: { replaceState } },
      {
        provide: LmsService,
        useValue: {
          getSchedule: () => of(sessions),
          getCheckIn: () => of(NOT_STARTED),
          startClass,
        },
      },
      {
        provide: AuthService,
        useValue: { hasRole: (r: Role) => r === Role.Instructor, getUserId: () => 5 },
      },
      { provide: LocationService, useValue: { read: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(CheckInComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, startClass, replaceState };
}

describe('CheckInComponent', () => {
  it('lists only the classes open for Start now', () => {
    const { el } = render([lesson(1, 5), lesson(2, 120), lesson(3, 0, 'Cancelled')]);

    expect(el.querySelectorAll('app-check-in-panel').length).toBe(1);
  });

  it('starts the one open class with the code from the admin’s QR, and drops it from the address', () => {
    const { startClass, replaceState } = render([lesson(1, 5)], '482913');

    expect(replaceState).toHaveBeenCalledWith('/check-in');
    expect(startClass).toHaveBeenCalledWith(1, { code: '482913' });
  });

  it('with two classes open, shows the code rather than starting either', () => {
    const { el, startClass } = render([lesson(1, 5), lesson(2, 10)], '482913');

    expect(startClass).not.toHaveBeenCalled();
    expect(el.textContent).toContain('482913');
  });

  it('says when the next class opens', () => {
    const { el } = render([lesson(2, 120)]);

    expect(el.textContent).toContain('No class to start right now');
    expect(el.textContent).toContain('Your next one today is');
  });
});
