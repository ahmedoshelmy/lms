import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MonthlyEvaluationSummary } from '../../core/interfaces/MonthlyEvaluation';
import { AuthService } from '../../core/services/auth.service';
import { LmsService } from '../../core/services/lms.service';
import { MonthlyReportPdfService } from '../../core/services/monthly-report-pdf.service';
import { NotificationService } from '../../core/services/notification.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { EvaluationsComponent } from './evaluations.component';

type Page = {
  rows: { set(rows: MonthlyEvaluationSummary[]): void };
  month: { set(m: string): void; (): string };
  saveAll(): Promise<void>;
};

/** The page with a stubbed server, built on the day given. */
function open(today: Date): { page: Page; asked: string[] } {
  vi.useFakeTimers();
  vi.setSystemTime(today);

  const asked: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: LmsService,
        useValue: {
          getEvaluations: (month: string) => {
            asked.push(month);
            return of([]);
          },
        },
      },
      { provide: AuthService, useValue: { hasRole: () => true, getUserId: () => 1 } },
      { provide: NotificationService, useValue: { showSuccess: vi.fn(), showWarn: vi.fn() } },
      { provide: MonthlyReportPdfService, useValue: { save: () => Promise.resolve() } },
    ],
  });

  const fixture = TestBed.createComponent(EvaluationsComponent);
  fixture.detectChanges();
  return { page: fixture.componentInstance as unknown as Page, asked };
}

const row = (id: number, studentId: number) =>
  ({
    id,
    studentId,
    groupId: 5,
    studentName: `Child ${id}`,
    groupName: 'G',
    status: 'Submitted',
  }) as unknown as MonthlyEvaluationSummary;

describe('EvaluationsComponent "save them all"', () => {
  afterEach(() => vi.useRealTimers());

  it('saves every report from the month it started on, even if the month changes', async () => {
    vi.useFakeTimers();
    const months: string[] = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LmsService,
          useValue: {
            getEvaluations: () => of([row(1, 11), row(2, 12)]),
            getEvaluation: (_s: number, _g: number, month: string) => {
              months.push(month);
              return of({});
            },
          },
        },
        { provide: AuthService, useValue: { hasRole: () => true, getUserId: () => 1 } },
        { provide: NotificationService, useValue: { showSuccess: vi.fn(), showWarn: vi.fn() } },
        { provide: MonthlyReportPdfService, useValue: { save: () => Promise.resolve() } },
      ],
    });
    const page = TestBed.createComponent(EvaluationsComponent).componentInstance as unknown as Page;
    page.month.set('2026-11');
    page.rows.set([row(1, 11), row(2, 12)]);

    const run = page.saveAll();
    await vi.advanceTimersByTimeAsync(0);
    // Somebody moves to December while the run is between files.
    page.month.set('2026-12');
    await vi.advanceTimersByTimeAsync(1_000);
    await run;

    expect(months).toEqual(['2026-11-01', '2026-11-01']);
  });
});

describe('the month the reports page opens on', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('is the month just gone early in a month', () => {
    const { page, asked } = open(new Date(2026, 10, 10, 9, 0));

    expect(page.month()).toBe('2026-10');
    expect(asked).toEqual(['2026-10-01']);
  });

  it('is this month from the 25th, when the reminders have started', () => {
    // Everybody arriving from a "reports due" notification was landing on last
    // month and had to change the box before they could write anything.
    const { page, asked } = open(new Date(2026, 10, 27, 9, 0));

    expect(page.month()).toBe('2026-11');
    expect(asked).toEqual(['2026-11-01']);
  });
});

describe('a child there is no report to write for', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  /** The page with a stubbed server and a stubbed dialog. */
  function list(opts: { answer?: string | null; status?: string } = {}) {
    const answer = opts.answer === undefined ? 'He stopped coming.' : opts.answer;
    const lms = {
      getEvaluations: () =>
        of([
          {
            id: opts.status ? 7 : null,
            studentId: 21,
            groupId: 3,
            studentName: 'Sara',
            groupName: 'Python L1',
            instructorName: 'Mona',
            month: '2026-10-01',
            status: opts.status ?? 'NotStarted',
            classesHeld: 4,
            attendanceRate: 0,
            excuseReason: opts.status === 'Excused' ? 'He stopped coming.' : null,
          },
        ] as unknown as MonthlyEvaluationSummary[]),
      excuseEvaluation: vi.fn(() => of({})),
      dismissEvaluationExcuse: vi.fn(() => of({})),
    };
    const confirm = {
      ask: vi.fn(() => Promise.resolve(answer !== null)),
      askText: vi.fn(() => Promise.resolve(answer)),
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: lms },
        { provide: AuthService, useValue: { hasRole: () => true, getUserId: () => 1 } },
        { provide: NotificationService, useValue: { showSuccess: vi.fn(), showWarn: vi.fn() } },
        { provide: MonthlyReportPdfService, useValue: { save: () => Promise.resolve() } },
        { provide: ConfirmService, useValue: confirm },
      ],
    });

    const fixture = TestBed.createComponent(EvaluationsComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as {
      excuse(row: MonthlyEvaluationSummary, event: Event): Promise<void>;
      dismissExcuse(row: MonthlyEvaluationSummary, event: Event): Promise<void>;
      rows(): MonthlyEvaluationSummary[];
      month(): string;
      saveable(): MonthlyEvaluationSummary[];
      statusLabel(status: string): string;
    };
    return { page, lms, confirm };
  }

  it('records the reason against the month on screen', async () => {
    const { page, lms } = list();

    await page.excuse(page.rows()[0], new Event('click'));

    expect(lms.excuseEvaluation).toHaveBeenCalledWith({
      studentId: 21,
      groupId: 3,
      month: `${page.month()}-01`,
      reason: 'He stopped coming.',
    });
  });

  it('does nothing where nobody typed a reason', async () => {
    const { page, lms } = list({ answer: null });

    await page.excuse(page.rows()[0], new Event('click'));

    expect(lms.excuseEvaluation).not.toHaveBeenCalled();
  });

  it('asks before operations throws a reason out', async () => {
    const { page, lms, confirm } = list({ status: 'Excused', answer: null });

    await page.dismissExcuse(page.rows()[0], new Event('click'));

    expect(confirm.ask).toHaveBeenCalled();
    expect(lms.dismissEvaluationExcuse).not.toHaveBeenCalled();
  });

  it('asks for the report after all once operations says so', async () => {
    const { page, lms } = list({ status: 'Excused' });

    await page.dismissExcuse(page.rows()[0], new Event('click'));

    expect(lms.dismissEvaluationExcuse).toHaveBeenCalledWith(7);
  });

  it('leaves an excused month out of "save them all": there is nothing to draw', () => {
    const { page } = list({ status: 'Excused' });

    expect(page.saveable()).toEqual([]);
  });

  it('calls it what the school calls it, not what the database does', () => {
    const { page } = list();

    expect(page.statusLabel('Excused')).toBe('No report needed');
  });
});
