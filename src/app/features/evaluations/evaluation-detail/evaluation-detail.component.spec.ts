import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import {
  EVALUATION_SECTIONS,
  EvaluationMetric,
  MonthlyEvaluation,
} from '../../../core/interfaces/MonthlyEvaluation';
import { Role } from '../../../core/interfaces/Role';
import { AuthService } from '../../../core/services/auth.service';
import { LmsService } from '../../../core/services/lms.service';
import { MonthlyReportPdfService } from '../../../core/services/monthly-report-pdf.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { EvaluationDetailComponent } from './evaluation-detail.component';

const METRICS: EvaluationMetric[] = EVALUATION_SECTIONS.flatMap((s) =>
  s.metrics.map((m) => m.metric)
);

function report(overrides: Partial<MonthlyEvaluation> = {}): MonthlyEvaluation {
  return {
    id: 40,
    studentId: 21,
    studentName: 'Sara',
    registeredStudentName: 'Sara Ahmed',
    groupId: 3,
    groupName: 'Python L1 – Sat',
    courseName: 'Python',
    courseLevel: 'L1',
    instructorId: 3,
    instructorName: 'Mona',
    month: '2026-10-01',
    status: 'Draft',
    technicalOverview: null,
    attendanceRate: 75,
    tasksRate: 50,
    assignmentsRate: 100,
    attendanceRateEdited: false,
    tasksRateEdited: false,
    assignmentsRateEdited: false,
    recommendations: null,
    ratings: METRICS.map((metric) => ({ metric, stars: 0 })),
    sessions: [
      { sessionId: 101, sessionNumber: 1, date: '2026-10-03', title: 'Loops', included: true },
      { sessionId: 102, sessionNumber: 2, date: '2026-10-10', title: 'Lists', included: false },
    ],
    attendance: {
      classesHeld: 4,
      present: 3,
      late: 0,
      absent: 1,
      excused: 0,
      notMarked: 0,
      tasksAsked: 2,
      tasksDone: 1,
      assignmentsAsked: 1,
      assignmentsDone: 1,
    },
    ...overrides,
  };
}

/** The page's protected members, driven as its template would. */
interface Page {
  setStars(metric: EvaluationMetric, stars: number): void;
  starsFor(metric: EvaluationMetric): number;
  toggleSession(id: number): void;
  studentName: { set(v: string): void };
  overview: { set(v: string): void };
  save(submit: boolean): void;
  release(): void;
  excuse(): Promise<void>;
  dismissExcuse(): Promise<void>;
  hasUnsavedChanges(): boolean;
}

function render(
  opts: {
    load?: () => unknown;
    role?: Role;
    saved?: MonthlyEvaluation;
    /** What the shared dialog answers: typed text, or null for backing out. */
    answer?: string | null;
  } = {}
) {
  const role = opts.role ?? Role.Instructor;
  const lms = {
    getEvaluation: vi.fn(opts.load ?? (() => of(report()))),
    saveEvaluation: vi.fn<(payload: unknown) => unknown>(() => of(opts.saved ?? report())),
    releaseEvaluation: vi.fn(() => of(report({ status: 'Released' }))),
    excuseEvaluation: vi.fn<(payload: unknown) => unknown>(() =>
      of(report({ status: 'Excused', excuseReason: 'He stopped coming.' }))
    ),
    dismissEvaluationExcuse: vi.fn(() => of(report({ status: 'Draft' }))),
  };
  const answer = opts.answer === undefined ? 'He stopped coming.' : opts.answer;
  const confirm = {
    ask: vi.fn(() => Promise.resolve(answer !== null)),
    askText: vi.fn(() => Promise.resolve(answer)),
  };
  const notify = { showSuccess: vi.fn(), showWarn: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: convertToParamMap({ studentId: '21', groupId: '3' }),
            queryParamMap: convertToParamMap({ month: '2026-10-01' }),
          },
        },
      },
      { provide: LmsService, useValue: lms },
      { provide: NotificationService, useValue: notify },
      { provide: MonthlyReportPdfService, useValue: { save: vi.fn() } },
      { provide: AuthService, useValue: { hasRole: (r: Role) => r === role } },
      { provide: ConfirmService, useValue: confirm },
    ],
  });
  const fixture = TestBed.createComponent(EvaluationDetailComponent);
  fixture.detectChanges();
  return {
    fixture,
    el: fixture.nativeElement as HTMLElement,
    page: fixture.componentInstance as unknown as Page,
    lms,
    notify,
    confirm,
  };
}

describe('Writing a monthly report', () => {
  it('says so when the report could not be loaded, and offers to try again', () => {
    const { fixture, el, lms } = render({ load: () => throwError(() => new Error('down')) });

    // Used to be a dead end: "could not be opened", and no way to try again.
    expect(el.querySelector('app-load-error')).not.toBeNull();

    lms.getEvaluation.mockReturnValue(of(report()));
    el.querySelector<HTMLButtonElement>('app-load-error button')!.click();
    fixture.detectChanges();
    expect(el.querySelector('app-load-error')).toBeNull();
    expect(lms.getEvaluation).toHaveBeenCalledTimes(2);
  });

  it('will not send a report to operations with a rating missing', () => {
    const { page, lms, notify } = render();
    METRICS.slice(1).forEach((m) => page.setStars(m, 4));

    page.save(true);

    expect(lms.saveEvaluation).not.toHaveBeenCalled();
    expect(notify.showWarn).toHaveBeenCalled();
  });

  it('saves a draft with what is on screen', () => {
    const { page, lms } = render();
    page.setStars('Communication', 5);
    page.toggleSession(102);
    page.overview.set('   ');
    // An emptied name prints the record's name rather than none.
    page.studentName.set('  ');

    page.save(false);

    const sent = lms.saveEvaluation.mock.calls[0][0] as Record<string, unknown>;
    expect(sent['submit']).toBe(false);
    expect(sent['studentName']).toBe('Sara Ahmed');
    expect(sent['technicalOverview']).toBeNull();
    expect(sent['sessionIds']).toEqual([101, 102]);
    expect(sent['ratings']).toContainEqual({ metric: 'Communication', stars: 5 });
  });

  it('takes a star back when the same one is clicked again', () => {
    const { page } = render();
    page.setStars('Collaboration', 3);
    page.setStars('Collaboration', 3);
    expect(page.starsFor('Collaboration')).toBe(0);
  });

  it('will not release over unsaved edits', () => {
    const { page, lms, notify } = render({ role: Role.Admin });
    page.setStars('Communication', 2);

    page.release();

    expect(lms.releaseEvaluation).not.toHaveBeenCalled();
    expect(notify.showWarn).toHaveBeenCalled();
  });

  it("keeps a released report as the parents' copy for the instructor", () => {
    const { page } = render({ load: () => of(report({ status: 'Released' })) });

    page.setStars('Communication', 5);

    expect(page.starsFor('Communication')).toBe(0);
    expect(page.hasUnsavedChanges()).toBe(false);
  });

  it('lets operations correct a released report', () => {
    const { page } = render({ role: Role.Admin, load: () => of(report({ status: 'Released' })) });

    page.setStars('Communication', 5);

    expect(page.hasUnsavedChanges()).toBe(true);
  });
});

describe('A child there is no report to write for', () => {
  it('sends the reason the instructor typed', async () => {
    const { page, lms, confirm } = render();

    await page.excuse();

    expect(confirm.askText).toHaveBeenCalled();
    expect(lms.excuseEvaluation).toHaveBeenCalledWith({
      studentId: 21,
      groupId: 3,
      month: '2026-10-01',
      reason: 'He stopped coming.',
    });
  });

  it('does nothing where the instructor backed out of the dialog', async () => {
    const { page, lms } = render({ answer: null });

    await page.excuse();

    expect(lms.excuseEvaluation).not.toHaveBeenCalled();
  });

  it('shows the reason, and says the month is answered', () => {
    const { el } = render({
      load: () => of(report({ status: 'Excused', excuseReason: 'He stopped coming.' })),
    });

    const banner = el.querySelector('.excuse')!.textContent!;
    expect(banner).toContain('He stopped coming.');
    expect(banner).toContain('answered');
  });

  it('lets operations ask for it after all', () => {
    const { el } = render({
      load: () => of(report({ status: 'Excused', excuseReason: 'He stopped coming.' })),
      role: Role.Admin,
    });

    expect(el.querySelector('.excuse button')).not.toBeNull();
  });

  it('does not offer the instructor a way to overrule their own reason', () => {
    const { el } = render({
      load: () => of(report({ status: 'Excused', excuseReason: 'He stopped coming.' })),
    });

    expect(el.querySelector('.excuse button')).toBeNull();
  });

  it('asks before throwing a reason out', async () => {
    const { page, lms, confirm } = render({
      load: () => of(report({ status: 'Excused', excuseReason: 'He stopped coming.' })),
      role: Role.Admin,
      answer: null,
    });

    await page.dismissExcuse();

    expect(confirm.ask).toHaveBeenCalled();
    expect(lms.dismissEvaluationExcuse).not.toHaveBeenCalled();
  });

  it('puts the report back on the instructor once operations asks for it', async () => {
    const { page, lms } = render({
      load: () => of(report({ status: 'Excused', excuseReason: 'He stopped coming.' })),
      role: Role.Admin,
    });

    await page.dismissExcuse();

    expect(lms.dismissEvaluationExcuse).toHaveBeenCalledWith(40);
  });

  it('offers no "no report needed" button once a reason is given', () => {
    const { el } = render({
      load: () => of(report({ status: 'Excused', excuseReason: 'He stopped coming.' })),
    });

    const labels = [...el.querySelectorAll('footer button')].map((b) => b.textContent!.trim());
    expect(labels).not.toContain('No report needed');
  });
});

describe('Borrowing from the syllabus', () => {
  interface Picker {
    openSyllabus(): void;
    pickLevel(levelId: number): void;
    syllabus(): { title: string }[];
  }

  it('says the syllabus could not be loaded, rather than that none is published', () => {
    const { fixture, el, lms } = render({ load: () => of(report({ topicId: 5 })) });
    const getCourseLevels = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(of([]));
    Object.assign(lms, { getCourseLevels, getCourseLevelSyllabus: vi.fn(() => of([])) });

    (fixture.componentInstance as unknown as Picker).openSyllabus();
    fixture.detectChanges();

    expect(el.textContent).not.toContain('No syllabus is published');
    el.querySelector<HTMLButtonElement>('.syllabus .load-error__retry')!.click();
    expect(getCourseLevels).toHaveBeenCalledTimes(2);
  });

  it("shows the level picked last, whichever level's sessions answer last", () => {
    const { fixture, lms } = render({ load: () => of(report({ topicId: 5 })) });
    const answers = new Map([
      [2, new Subject<{ id: number; sessionNumber: number; title: string }[]>()],
      [3, new Subject<{ id: number; sessionNumber: number; title: string }[]>()],
    ]);
    Object.assign(lms, {
      getCourseLevelSyllabus: vi.fn((_topic: number, level: number) => answers.get(level)!),
    });
    const page = fixture.componentInstance as unknown as Picker;

    page.pickLevel(2);
    page.pickLevel(3);
    answers.get(3)!.next([{ id: 1, sessionNumber: 1, title: 'Level 3 loops' }]);
    answers.get(2)!.next([{ id: 2, sessionNumber: 1, title: 'Level 2 loops' }]);

    expect(page.syllabus().map((s) => s.title)).toEqual(['Level 3 loops']);
  });
});
