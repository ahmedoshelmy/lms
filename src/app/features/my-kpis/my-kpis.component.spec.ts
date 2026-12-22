import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { InstructorKpi } from '../../core/interfaces/InstructorKpi';
import { KpiService } from '../../core/services/kpi.service';
import { LmsService } from '../../core/services/lms.service';
import { InstructorLateness } from '../../core/interfaces/CheckIn';
import { kpiRow } from '../../testing/kpi-test-data';
import { MyKpisComponent } from './my-kpis.component';

const MY_MONTH: InstructorLateness = {
  instructorId: 5,
  instructorName: 'Omar',
  classes: 20,
  arrivals: 9,
  lateArrivals: 2,
  lateArrivalRate: 22,
  minutesLost: 17,
  notRecorded: 1,
  unconfirmed: 0,
  excused: 1,
  timetableClashes: 0,
  notable: [],
};

function render(rows: InstructorKpi[], punctuality: InstructorLateness | null = MY_MONTH) {
  TestBed.configureTestingModule({
    providers: [
      { provide: KpiService, useValue: { getMine: () => of(rows) } },
      { provide: LmsService, useValue: { getMyLateness: () => of(punctuality) } },
    ],
  });
  const fixture = TestBed.createComponent(MyKpisComponent);
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('MyKpisComponent', () => {
  it('shows the latest approved month in full, the earlier ones in the table', async () => {
    const { fixture, el } = render([
      kpiRow({ month: '2026-09', overall: 70 }),
      kpiRow({ month: '2026-10', overall: 88 }),
    ]);
    await fixture.whenStable();

    expect(el.querySelector('h2')?.textContent).toContain('October 2026');
    expect(el.querySelector('tbody')?.textContent).toContain('September 2026');
  });

  it('says why there is nothing yet', async () => {
    const { fixture, el } = render([]);
    await fixture.whenStable();
    expect(el.textContent).toContain('No approved months yet');
  });

  it('shows this month’s punctuality, for information only', async () => {
    const { fixture, el } = render([]);
    await fixture.whenStable();

    const section = el.querySelector('[aria-labelledby="my-punctuality-title"]')!;
    expect(section.textContent).toContain('2 of 9');
    expect(section.textContent).toContain('not part of your score yet');
  });
});
