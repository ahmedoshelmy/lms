import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../core/interfaces/Role';
import { AuthService } from '../../core/services/auth.service';
import { LmsService } from '../../core/services/lms.service';
import { ScheduleSession } from '../../core/interfaces/ScheduleSession';
import { DashboardComponent, dashboardRanges } from './dashboard.component';

function start(role: Role, schedule: () => Observable<ScheduleSession[]> = () => of([])) {
  const lms = {
    getSchedule: vi.fn<(from?: Date, to?: Date) => Observable<ScheduleSession[]>>(schedule),
    getCourses: vi.fn(() => of([])),
    getAttendanceSummary: vi.fn(() => of(null)),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: LmsService, useValue: lms },
      { provide: AuthService, useValue: { hasRole: (r: Role) => r === role, getUserId: () => 1 } },
    ],
  });
  const fixture = TestBed.createComponent(DashboardComponent);
  fixture.componentInstance.ngOnInit();
  return Object.assign(lms, { fixture });
}

const calls = (lms: ReturnType<typeof start>) =>
  lms.getSchedule.mock.calls.length +
  lms.getCourses.mock.calls.length +
  lms.getAttendanceSummary.mock.calls.length;

describe('DashboardComponent', () => {
  it('loads the instructor view for an instructor', () => {
    expect(calls(start(Role.Instructor))).toBeGreaterThan(0);
  });

  for (const role of [Role.Admin, Role.Sales, Role.Student]) {
    it(`sends nothing for ${Role[role]}, whose overview loads its own data`, () => {
      expect(calls(start(role))).toBe(0);
    });
  }
});

describe('DashboardComponent for an instructor', () => {
  it("asks for the week's and the month's classes once, covering both", () => {
    const lms = start(Role.Instructor);

    expect(lms.getSchedule).toHaveBeenCalledTimes(1);
    const [from, to] = lms.getSchedule.mock.calls[0];
    const { week, month } = dashboardRanges(new Date());
    expect(from!.getTime()).toBe(Math.min(week.from.getTime(), month.from.getTime()));
    expect(to!.getTime()).toBe(Math.max(week.to.getTime(), month.to.getTime()));
  });

  it('says the classes could not be loaded, rather than that there are none', () => {
    const lms = start(Role.Instructor, () => throwError(() => new Error('down')));
    lms.fixture.detectChanges();
    const page = lms.fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain('Your classes could not be loaded');
    expect(page.textContent).not.toContain('No sessions found');

    const before = lms.getSchedule.mock.calls.length;
    page.querySelector<HTMLButtonElement>('.load-error__retry')!.click();
    expect(lms.getSchedule).toHaveBeenCalledTimes(before + 1);
  });
});

describe('dashboardRanges', () => {
  it('takes in the whole school week when it reaches into the next month', () => {
    // Saturday 28 November 2026: its week runs to Friday 4 December.
    const { week, month } = dashboardRanges(new Date(2026, 10, 28, 12));

    expect(week.from.getTime()).toBe(new Date(2026, 10, 28).getTime());
    expect(week.to.getTime()).toBe(new Date(2026, 11, 5).getTime());
    expect(month.to.getTime()).toBe(new Date(2026, 11, 1).getTime());
  });
});
