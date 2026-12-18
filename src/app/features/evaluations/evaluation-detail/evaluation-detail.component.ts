import {
  Component,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { LmsService } from '../../../core/services/lms.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { AuthService } from '../../../core/services/auth.service';
import { Role } from '../../../core/interfaces/Role';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { MonthlyReportPdfService } from '../../../core/services/monthly-report-pdf.service';
import { CourseLevel } from '../../../core/interfaces/CourseLevel';
import { SessionSyllabus } from '../../../core/interfaces/SessionSyllabus';
import {
  EVALUATION_SECTIONS,
  EvaluationMetric,
  MonthlyEvaluation,
  RECOMMENDATION_SUGGESTIONS,
} from '../../../core/interfaces/MonthlyEvaluation';
import { LoadErrorComponent } from '../../../shared/components/load-error/load-error.component';
import { reportingMonth } from '../../../core/utils/date.utils';
import { latestRequest } from '../../../core/utils/latest-request';

/**
 * One child's month, filled in as far as the school can fill it.
 *
 * The page opens with the facts already written: which classes ran, how the
 * child was marked, what was covered. Every one of them can be typed over, and
 * the page says which ones were, because the instructor was in the room and
 * the register was not always taken.
 */
@Component({
  selector: 'app-evaluation-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [DatePipe, FormsModule, RouterModule, LoadErrorComponent],
  templateUrl: './evaluation-detail.component.html',
  styleUrl: './evaluation-detail.component.scss',
})
export class EvaluationDetailComponent implements OnInit, HasUnsavedChanges {
  private lms = inject(LmsService);
  private auth = inject(AuthService);
  private notify = inject(NotificationService);
  private confirm = inject(ConfirmService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private pdf = inject(MonthlyReportPdfService);

  protected readonly sections = EVALUATION_SECTIONS;
  protected readonly suggestions = RECOMMENDATION_SUGGESTIONS;
  protected readonly stars = [1, 2, 3, 4, 5];

  protected readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));

  protected loading = signal(true);
  protected loadFailed = signal(false);
  protected saving = signal(false);
  protected downloading = signal(false);
  protected report = signal<MonthlyEvaluation | null>(null);

  // What the instructor has in front of them, kept apart from what was loaded
  // so "counted" and "typed over" stay distinguishable.
  protected studentName = signal('');
  protected overview = signal('');
  protected attendanceRate = signal(0);
  protected tasksRate = signal(0);
  protected assignmentsRate = signal(0);
  protected recommendations = signal('');
  protected ratings = signal<Record<string, number>>({});
  protected included = signal<Record<number, boolean>>({});

  // ── Borrowing from the syllabus ──────────────────────────────────────────
  // A month can straddle the end of one level and the start of the next, and
  // a class can cover something out of order. The classes the group actually
  // had are the starting point, not the limit.
  protected showSyllabus = signal(false);
  protected levels = signal<CourseLevel[]>([]);
  protected pickedLevelId = signal<number | null>(null);
  protected syllabus = signal<SessionSyllabus[]>([]);
  protected loadingSyllabus = signal(false);
  /** The levels, or the level's sessions, could not be read: said, with a retry. */
  protected readonly levelsFailed = signal(false);
  protected readonly syllabusFailed = signal(false);
  private readonly syllabusRequest = latestRequest();

  protected readonly monthLabel = computed(() => {
    const month = this.report()?.month;
    return month
      ? new Date(`${month.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', {
          month: 'long',
          year: 'numeric',
        })
      : '';
  });

  /**
   * Whether the instructor has said there is not going to be a report, and
   * why. The page stays editable: writing it is how the reason comes off.
   */
  protected readonly excused = computed(() => this.report()?.status === 'Excused');

  /** A released report is a parent's copy; only operations may reopen it. */
  protected readonly locked = computed(
    () => this.report()?.status === 'Released' && !this.isAdmin()
  );

  /**
   * The report as it stands on screen, edits and all.
   *
   * The PDF used to be drawn from the last thing the server sent back, so
   * ratings and rates typed in but not yet saved came out empty -- which reads
   * as a broken document rather than as unsaved work.
   */
  protected readonly edited = computed<MonthlyEvaluation | null>(() => {
    const loaded = this.report();
    if (!loaded) return null;

    return {
      ...loaded,
      studentName: this.printedName(),
      technicalOverview: this.overview(),
      attendanceRate: this.attendanceRate(),
      tasksRate: this.tasksRate(),
      assignmentsRate: this.assignmentsRate(),
      recommendations: this.recommendations(),
      ratings: loaded.ratings.map((rating) => ({
        ...rating,
        stars: this.ratings()[rating.metric] ?? 0,
      })),
      sessions: loaded.sessions.map((session) => ({
        ...session,
        included: this.included()[session.sessionId] ?? false,
      })),

      // A rate typed over the counted one is an edit whether or not it has
      // been saved yet, and the PDF decides what to print from these.
      tasksRateEdited: this.tasksRate() !== (this.counted()?.tasks ?? 0),
      assignmentsRateEdited: this.assignmentsRate() !== (this.counted()?.assignments ?? 0),
      attendanceRateEdited: this.attendanceRate() !== (this.counted()?.attendance ?? 0),
    };
  });

  /** Whether anything on screen differs from what the server last stored. */
  protected readonly unsaved = computed(() => {
    const loaded = this.report();
    const current = this.edited();
    if (!loaded || !current) return false;

    return (
      loaded.studentName !== current.studentName ||
      (loaded.technicalOverview ?? '') !== (current.technicalOverview ?? '') ||
      (loaded.recommendations ?? '') !== (current.recommendations ?? '') ||
      loaded.attendanceRate !== current.attendanceRate ||
      loaded.tasksRate !== current.tasksRate ||
      loaded.assignmentsRate !== current.assignmentsRate ||
      loaded.ratings.some((rating, index) => rating.stars !== current.ratings[index]?.stars) ||
      loaded.sessions.some(
        (session, index) => session.included !== current.sessions[index]?.included
      )
    );
  });

  /**
   * The name to print: what has been typed, or the record's name where the
   * field has been emptied. A report with no name on it is worse than one
   * carrying the name the school has.
   */
  protected readonly printedName = computed(
    () => this.studentName().trim() || this.report()?.registeredStudentName || ''
  );

  /** Whether the report prints a name other than the one on the record. */
  protected readonly renamed = computed(() => {
    const report = this.report();
    return !!report && this.printedName() !== report.registeredStudentName;
  });

  protected readonly ratedCount = computed(
    () => Object.values(this.ratings()).filter((stars) => stars >= 1).length
  );

  protected readonly allRated = computed(
    () => this.ratedCount() === this.sections.reduce((n, s) => n + s.metrics.length, 0)
  );

  /** What the registers say, for the line under each rate. */
  protected readonly counted = computed(() => {
    const a = this.report()?.attendance;
    if (!a) return null;

    return {
      attendance: share(a.present + a.late, a.classesHeld),
      tasks: share(a.tasksDone, a.tasksAsked),
      assignments: share(a.assignmentsDone, a.assignmentsAsked),
      attendanceNote: `${a.present + a.late} of ${a.classesHeld} classes${
        a.notMarked ? `, ${a.notMarked} with no register` : ''
      }`,
      tasksNote: a.tasksAsked
        ? `${a.tasksDone} of ${a.tasksAsked} recorded`
        : 'Nothing recorded in the register',
      assignmentsNote: a.assignmentsAsked
        ? `${a.assignmentsDone} of ${a.assignmentsAsked} recorded`
        : 'Nothing recorded in the register',
    };
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    const studentId = Number(this.route.snapshot.paramMap.get('studentId'));
    const groupId = Number(this.route.snapshot.paramMap.get('groupId'));
    const month = this.route.snapshot.queryParamMap.get('month') ?? defaultReportMonth();

    this.loading.set(true);
    this.loadFailed.set(false);
    this.lms.getEvaluation(studentId, groupId, month).subscribe({
      next: (report) => {
        this.apply(report);
        this.loading.set(false);
      },
      // A failure used to end at "could not be opened", with no way to try again.
      error: () => {
        this.loading.set(false);
        this.loadFailed.set(true);
      },
    });
  }

  private apply(report: MonthlyEvaluation): void {
    this.report.set(report);
    this.studentName.set(report.studentName);
    this.overview.set(report.technicalOverview ?? '');
    this.attendanceRate.set(report.attendanceRate);
    this.tasksRate.set(report.tasksRate);
    this.assignmentsRate.set(report.assignmentsRate);
    this.recommendations.set(report.recommendations ?? '');
    this.ratings.set(Object.fromEntries(report.ratings.map((r) => [r.metric, r.stars])));
    this.included.set(Object.fromEntries(report.sessions.map((s) => [s.sessionId, s.included])));
  }

  /**
   * Opens the syllabus picker, loading the levels of this group's subject.
   *
   * Only the subject it is taking: a Python report has no business offering
   * robotics sessions, and a list of every level in the school would be sixty
   * entries deep.
   */
  protected openSyllabus(): void {
    this.showSyllabus.set(!this.showSyllabus());

    if (!this.showSyllabus() || this.levels().length > 0) return;
    this.loadLevels();
  }

  protected loadLevels(): void {
    const topicId = this.report()?.topicId;
    if (!topicId) return;

    this.levelsFailed.set(false);
    this.lms.getCourseLevels(topicId).subscribe({
      next: (levels) => {
        this.levels.set(levels ?? []);
        const current = this.report()?.courseLevelId ?? levels?.[0]?.id ?? null;
        if (current) this.pickLevel(current);
      },
      // Not "no syllabus is published", which is what a failure used to read as.
      error: () => {
        this.levels.set([]);
        this.levelsFailed.set(true);
      },
    });
  }

  protected pickLevel(levelId: number): void {
    const topicId = this.report()?.topicId;
    this.pickedLevelId.set(levelId);
    if (!topicId) return;

    this.loadingSyllabus.set(true);
    this.syllabusFailed.set(false);
    this.syllabus.set([]);
    this.lms
      .getCourseLevelSyllabus(topicId, levelId)
      // Clicking Level 2 and then Level 3 must show Level 3, whichever answers last.
      .pipe(this.syllabusRequest.latest())
      .subscribe({
        next: (sessions) => {
          this.syllabus.set(
            [...(sessions ?? [])].sort((a, b) => a.sessionNumber - b.sessionNumber)
          );
          this.loadingSyllabus.set(false);
        },
        error: () => {
          this.syllabus.set([]);
          this.loadingSyllabus.set(false);
          this.syllabusFailed.set(true);
        },
      });
  }

  protected retrySyllabus(): void {
    const levelId = this.pickedLevelId();
    if (levelId) this.pickLevel(levelId);
  }

  /** The level being browsed, for the heading on each borrowed paragraph. */
  protected readonly pickedLevel = computed(
    () => this.levels().find((level) => level.id === this.pickedLevelId()) ?? null
  );

  /**
   * Adds a syllabus session's write-up to the overview.
   *
   * Appended rather than replacing, and named with its level, so a month that
   * covered the last of one level and the first of the next reads as what it
   * was. Adding the same one twice does nothing.
   */
  protected addFromSyllabus(session: SessionSyllabus): void {
    if (this.locked()) return;

    const level = this.pickedLevel();
    const label = level
      ? `Session ${session.sessionNumber} (Level ${level.level}) — ${session.title}`
      : `Session ${session.sessionNumber} — ${session.title}`;

    if (this.overview().includes(label)) return;

    const body = session.parentSummary?.trim() || session.content?.trim();
    const paragraph = body ? `${label}: ${body}` : `${label}.`;
    const current = this.overview().trim();

    this.overview.set(current ? `${current}\n\n${paragraph}` : paragraph);
  }

  protected starsFor(metric: EvaluationMetric): number {
    return this.ratings()[metric] ?? 0;
  }

  protected setStars(metric: EvaluationMetric, stars: number): void {
    if (this.locked()) return;
    // Clicking the star already given takes it back, which is the only way to
    // undo a misclick without a second control.
    const next = this.starsFor(metric) === stars ? 0 : stars;
    this.ratings.update((all) => ({ ...all, [metric]: next }));
  }

  protected toggleSession(sessionId: number): void {
    if (this.locked()) return;
    this.included.update((all) => ({ ...all, [sessionId]: !all[sessionId] }));
  }

  /**
   * Rewrites the overview from whichever classes are ticked now, throwing away
   * any edits. Offered as a button rather than done automatically, because
   * silently replacing somebody's writing is worse than making them ask.
   */
  protected rewriteOverview(): void {
    const report = this.report();
    if (!report || this.locked()) return;

    const text = report.sessions
      .filter((s) => this.included()[s.sessionId])
      .map((s) =>
        s.parentSummary?.trim()
          ? `Session ${s.sessionNumber} — ${s.title}: ${s.parentSummary.trim()}`
          : `Session ${s.sessionNumber} — ${s.title}.`
      )
      .join('\n\n');

    this.overview.set(text);
  }

  /** Puts the record's name back, for a change made by mistake. */
  protected useRegisteredName(): void {
    const report = this.report();
    if (!report || this.locked()) return;
    this.studentName.set(report.registeredStudentName);
  }

  protected addSuggestion(line: string): void {
    if (this.locked()) return;
    const current = this.recommendations().trim();
    if (current.split('\n').some((existing) => existing.trim() === line)) return;
    this.recommendations.set(current ? `${current}\n${line}` : line);
  }

  protected save(submit: boolean): void {
    const report = this.report();
    if (!report) return;

    if (submit && !this.allRated()) {
      this.notify.showWarn('Every rating needs a score before this can go to operations.');
      return;
    }

    this.saving.set(true);
    this.lms
      .saveEvaluation({
        studentId: report.studentId,
        groupId: report.groupId,
        month: report.month,
        studentName: this.printedName(),
        technicalOverview: this.overview().trim() || null,
        attendanceRate: this.attendanceRate(),
        tasksRate: this.tasksRate(),
        assignmentsRate: this.assignmentsRate(),
        recommendations: this.recommendations().trim() || null,
        ratings: Object.entries(this.ratings()).map(([metric, stars]) => ({
          metric: metric as EvaluationMetric,
          stars,
        })),
        sessionIds: Object.entries(this.included())
          .filter(([, on]) => on)
          .map(([id]) => Number(id)),
        submit,
      })
      .subscribe({
        next: (saved) => {
          this.apply(saved);
          this.saving.set(false);
          this.notify.showSuccess(
            submit
              ? `${saved.studentName}'s report is with operations.`
              : 'Saved. Nobody sees it until you send it on.'
          );
        },
        error: () => this.saving.set(false),
      });
  }

  protected release(): void {
    const id = this.report()?.id;
    if (!id) return;

    // Releasing sends the stored copy and then shows it, which used to wipe
    // whatever had been typed since the last save. The button is disabled
    // while anything is unsaved; this is the backstop.
    if (this.unsaved()) {
      this.notify.showWarn('Save your changes first, then release.');
      return;
    }

    this.saving.set(true);
    this.lms.releaseEvaluation(id).subscribe({
      next: (saved) => {
        this.apply(saved);
        this.saving.set(false);
        this.notify.showSuccess('Released. This is the copy the parents get.');
      },
      error: () => this.saving.set(false),
    });
  }

  /**
   * Says there is not going to be a report for this child, and why.
   *
   * Kept apart from saving: a reason is not a draft, and a report of fourteen
   * invented scores for a child who stopped coming is worse than a sentence
   * saying so.
   */
  protected async excuse(): Promise<void> {
    const report = this.report();
    if (!report || this.saving()) return;

    const reason = await this.confirm.askText({
      header: `No report for ${this.printedName()}?`,
      message:
        'Say why, in your own words. It counts as this month answered, and ' +
        'operations can see the reason and ask for the report anyway.',
      acceptLabel: 'Save the reason',
      rejectLabel: 'Never mind',
      input: {
        label: 'Why there is not going to be a report',
        placeholder: 'He stopped coming after the first class.',
        required: true,
      },
    });
    if (!reason) return;

    this.saving.set(true);
    this.lms
      .excuseEvaluation({
        studentId: report.studentId,
        groupId: report.groupId,
        month: report.month,
        reason,
      })
      .subscribe({
        next: (saved) => {
          this.apply(saved);
          this.saving.set(false);
          this.notify.showSuccess('Noted. This month is answered for this child.');
        },
        error: () => this.saving.set(false),
      });
  }

  /** Operations throwing the reason out, so the report is owed after all. */
  protected async dismissExcuse(): Promise<void> {
    const report = this.report();
    if (!report?.id || this.saving()) return;

    const confirmed = await this.confirm.ask({
      header: 'Ask for this report after all?',
      message:
        `${report.instructorName} said: "${report.excuseReason}" ` +
        'Dismissing it puts the child back on their list for the month, and ' +
        'they are told it is wanted.',
      acceptLabel: 'Ask for it',
      rejectLabel: 'Leave the reason',
    });
    if (!confirmed) return;

    this.saving.set(true);
    this.lms.dismissEvaluationExcuse(report.id).subscribe({
      next: (saved) => {
        this.apply(saved);
        this.saving.set(false);
        this.notify.showSuccess('The instructor has been asked to write it.');
      },
      error: () => this.saving.set(false),
    });
  }

  protected async download(): Promise<void> {
    const report = this.edited();
    if (!report) return;

    this.downloading.set(true);
    try {
      await this.pdf.save(report);
    } finally {
      this.downloading.set(false);
    }
  }

  protected back(): void {
    this.router.navigate(['/evaluations']);
  }

  /** Read by unsavedChangesGuard before the route changes. */
  hasUnsavedChanges(): boolean {
    return this.unsaved() && !this.locked();
  }

  /** Closing or reloading the tab is outside the router, so the browser asks. */
  @HostListener('window:beforeunload', ['$event'])
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}

function share(part: number, whole: number): number {
  if (whole <= 0 || part <= 0) return 0;
  return Math.min(100, Math.round((part / whole) * 100));
}

/**
 * The month to report on when the URL does not say.
 *
 * Only reached by opening the address by hand -- the list always passes the
 * month it is showing -- but it has to agree with the list, or the same row
 * would be a different month depending on how it was opened.
 */
function defaultReportMonth(): string {
  return `${reportingMonth()}-01`;
}
