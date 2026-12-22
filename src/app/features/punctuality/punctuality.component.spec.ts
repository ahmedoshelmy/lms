import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { InstructorLateness, TodayClass } from '../../core/interfaces/CheckIn';
import { LmsService } from '../../core/services/lms.service';
import { PunctualityComponent } from './punctuality.component';

const TODAY: TodayClass[] = [
  {
    sessionId: 11,
    startsAt: '2026-12-23T08:00:00Z',
    endsAt: '2026-12-23T09:30:00Z',
    instructorId: 5,
    instructorName: 'Omar',
    title: 'PY-104 · Loops',
    place: 'Dokki',
    startedAt: '2026-12-23T08:14:00Z',
    startConfirmed: false,
    endedAt: null,
    minutesLate: 14,
    state: 'Late',
  },
  {
    sessionId: 12,
    startsAt: '2026-12-23T10:00:00Z',
    endsAt: '2026-12-23T11:30:00Z',
    instructorId: 6,
    instructorName: 'Hana',
    title: 'WD-083 · Forms',
    place: 'MOA',
    startedAt: null,
    startConfirmed: false,
    endedAt: null,
    minutesLate: 0,
    state: 'LateNow',
  },
];

const MONTH: InstructorLateness[] = [
  {
    instructorId: 5,
    instructorName: 'Omar',
    classes: 20,
    arrivals: 9,
    lateArrivals: 2,
    lateArrivalRate: 22,
    minutesLost: 17,
    notRecorded: 1,
    unconfirmed: 1,
    excused: 0,
    timetableClashes: 1,
    notable: [
      {
        sessionId: 11,
        startsAt: '2026-12-02T08:00:00Z',
        title: 'PY-104 · Loops',
        place: 'Dokki',
        startedAt: '2026-12-02T08:14:00Z',
        minutesLate: 14,
        band: 'Late',
        isArrival: true,
        excused: false,
        excuseReason: null,
        timetableClash: false,
        startConfirmed: false,
      },
    ],
  },
];

function render() {
  const getLateness = vi.fn(() => of(MONTH));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: LmsService,
        useValue: {
          getTodayClasses: () => of(TODAY),
          getLateness,
          getCheckInCode: () =>
            of({ code: '482913', refreshesAt: new Date(Date.now() + 40_000).toISOString() }),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(PunctualityComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const tab = (name: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('[role="group"] button')).find((b) =>
      b.textContent?.includes(name)
    )!;
  return { fixture, el, tab, getLateness };
}

describe('PunctualityComponent', () => {
  it('shows today’s classes and counts the ones needing a look', () => {
    const { el, tab } = render();

    expect(el.textContent).toContain('Started late');
    expect(el.textContent).toContain('(14 min)');
    expect(el.textContent).toContain('not confirmed');
    expect(el.textContent).toContain('Not started, late');
    expect(tab('Today').textContent).toContain('1');
  });

  it('shows the month as late arrivals over arrivals, with the classes behind it', () => {
    const { fixture, el, tab, getLateness } = render();

    tab('Month').click();
    fixture.detectChanges();

    expect(getLateness).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('2 of 9');
    expect(el.textContent).toContain('(22%)');

    el.querySelector<HTMLButtonElement>('[aria-expanded]')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('14 min late');
  });

  it('shows the code with a QR for the front desk', () => {
    const { fixture, el, tab } = render();

    tab('Check-in code').click();
    fixture.detectChanges();

    expect(el.textContent).toContain('482913');
    expect(el.querySelector('svg[role="img"]')).toBeTruthy();
  });
});
