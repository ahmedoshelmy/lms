import {
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  PLATFORM_ID,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { catchError, of } from 'rxjs';
import { LmsService } from '../../../core/services/lms.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AuthService } from '../../../core/services/auth.service';
import { Role, parseRole } from '../../../core/interfaces/Role';
import { User } from '../../../core/interfaces/User';
import {
  ScheduleSession,
  SessionAttendanceItem,
  UpdateSessionPayload,
} from '../../../core/interfaces/ScheduleSession';
import { getSessionCode, getSessionDisplayTopic } from '../../../core/utils/session-code.utils';
import {
  cancellationNote,
  isNewCancellation,
  isOnHold,
} from '../../../core/utils/cancellation.utils';
import { CancelSessionPayload } from '../../../core/interfaces/History';
import {
  REGISTER_OPENS_MINUTES_BEFORE,
  RegisterMark,
  buildRegisterPayload,
  registerNotYetOpen,
} from '../../../core/utils/attendance.utils';
import { SessionStatus } from '../../../core/enums/SessionStatus';
import { ConfirmService } from '../../../core/services/confirm.service';
import { Candidate } from '../../../core/interfaces/Sales';
import { SessionSyllabusComponent } from '../../../shared/components/session-syllabus/session-syllabus.component';
import { CancelSessionDialogComponent } from '../../../shared/components/cancel-session-dialog/cancel-session-dialog.component';
import { ClockFormatService } from '../../../core/services/clock-format.service';
import { fromIsoDate, toIsoDate } from '../../../core/utils/date.utils';
import { isSameSchoolWeek } from '../../../core/utils/week.utils';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { KEPT_AND_CANCELLED, deleteOutcome } from '../../../core/utils/session-delete.utils';
import { StudentPickerComponent } from '../../../shared/components/student-picker/student-picker.component';
import { LoadErrorComponent } from '../../../shared/components/load-error/load-error.component';
import { OperationsService } from '../../../core/services/operations.service';
import { latestRequest } from '../../../core/utils/latest-request';

export type StudentStatus = RegisterMark;

export interface StudentAttendanceRecord {
  studentId: number;
  studentName: string;
  studentEmail: string;
  status: StudentStatus;
  recordId?: number;
  isSaved?: boolean;

  /**
   * Whether they did the task and handed in the assignment. Null means nobody
   * was asked -- a session with no task set, or one marked before the register
   * carried the question -- which the monthly report treats differently from
   * not having done it.
   */
  taskDone?: boolean | null;
  assignmentDone?: boolean | null;
}

function sessionStatusToApiEnum(statusStr: string): number {
  const norm = (statusStr || '').toLowerCase();
  if (norm.includes('cancel')) return SessionStatus.Cancelled;
  if (norm.includes('completed')) return SessionStatus.Completed;
  return SessionStatus.Scheduled;
}

/** A line of the register as the server has it. */
function rollRecord(a: SessionAttendanceItem): StudentAttendanceRecord {
  return {
    studentId: a.studentId,
    studentName: a.studentName || `Student #${a.studentId}`,
    studentEmail: a.studentEmail || '',
    status: normalizeAttendanceStatus(a.status),
    recordId: a.id,
    isSaved: true,
    taskDone: a.taskDone ?? null,
    assignmentDone: a.assignmentDone ?? null,
  };
}

function normalizeAttendanceStatus(raw: any): StudentStatus {
  if (raw === undefined || raw === null) return 'Pending';
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'present' || s === '1') return 'Present';
    if (s === 'absent' || s === '2') return 'Absent';
    if (s === 'late' || s === '3') return 'Late';
    if (s === 'excused' || s === '4') return 'Excused';
    if (s === 'pending') return 'Pending';
  }
  if (raw === 1) return 'Present';
  if (raw === 2) return 'Absent';
  if (raw === 3) return 'Late';
  if (raw === 4) return 'Excused';
  return 'Pending';
}

@Component({
  selector: 'app-session-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    SelectModule,
    ButtonModule,
    DialogModule,
    SessionSyllabusComponent,
    CancelSessionDialogComponent,
    StudentPickerComponent,
    LoadErrorComponent,
  ],
  templateUrl: './session-detail.component.html',
  styleUrls: [
    './session-detail.component.scss',
    './session-register.phone.scss',
    './session-detail.extras.scss',
  ],
})
export class SessionDetailComponent implements OnInit, HasUnsavedChanges {
  /** Times read as 16:30 or 4:30 pm, whichever the reader chose. */
  protected readonly clock = inject(ClockFormatService);

  private lms = inject(LmsService);
  private notify = inject(NotificationService);
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private confirm = inject(ConfirmService);
  private destroyRef = inject(DestroyRef);
  private operations = inject(OperationsService);
  private readonly sessionRequest = latestRequest();

  /**
   * The time, kept current while the page is open, so a register that was not
   * open yet opens by itself half an hour before the class.
   */
  private readonly now = signal(Date.now());
  protected readonly registerOpensMinutesBefore = REGISTER_OPENS_MINUTES_BEFORE;

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      const tick = setInterval(() => this.now.set(Date.now()), 30_000);
      this.destroyRef.onDestroy(() => clearInterval(tick));
    }
  }

  session = signal<ScheduleSession | null>(null);
  records = signal<StudentAttendanceRecord[]>([]);
  loading = signal(true);
  saving = signal(false);

  /** The class could not be loaded; the page says so and offers to try again. */
  readonly loadFailed = signal(false);

  /** The class asked for, so a retry asks for the same one. */
  private requestedId: number | null = null;

  /**
   * The register as the server last had it, which "Reset" goes back to. Kept
   * up to date as the page changes it -- a save, a child added or taken off --
   * rather than read off the session as first loaded: Reset after a save used
   * to bring back the marks from before it, and children already taken off.
   */
  private savedRecords: StudentAttendanceRecord[] = [];

  getSessionCode(s: any): string {
    return getSessionCode(s);
  }

  getSessionDisplayTopic(s: any): string {
    return getSessionDisplayTopic(s);
  }
  isDirty = signal(false);
  searchQuery = signal('');
  rosterStatusFilter = signal<'all' | StudentStatus>('all');

  // Edit state
  isEditing = signal(false);
  instructors = signal<User[]>([]);
  editInstructorId = signal<number>(0);
  editStatus = signal<string>('');
  editStartTime = signal<string>('');
  editEndTime = signal<string>('');
  editDate = signal<string>('');
  showCancelDialog = signal<boolean>(false);
  deleting = signal(false);
  showFutureWeekConfirmModal = signal<boolean>(false);

  /** Names the class in the cancellation dialog, so nobody cancels the wrong one. */
  readonly cancelLabel = computed(() => {
    const s = this.session();
    if (!s) return 'This class';
    const when = s.startsAt
      ? new Date(s.startsAt).toLocaleDateString('en-GB', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        })
      : '';
    return `${s.groupName ?? 'This class'} on ${when}`.trim();
  });
  showDeleteModal = signal<boolean>(false);

  readonly isAdmin = computed(
    () => this.auth.hasRole(Role.Instructor) || this.auth.hasRole(Role.Admin)
  );
  readonly isInstructor = computed(() => this.auth.hasRole(Role.Instructor));
  readonly canEdit = computed(() => this.auth.hasRole(Role.Admin));

  /**
   * Who sees the register. Students can open a session page too, and used to
   * get the whole class list -- names, emails, everyone's marks -- with the
   * buttons to change them. They see their own mark instead.
   */
  readonly isStaff = computed(
    () => this.auth.hasRole(Role.Admin) || this.auth.hasRole(Role.Instructor)
  );

  /** The signed-in student's own line on the register, if they are on it. */
  readonly myRecord = computed(() => {
    const me = this.auth.getUserId();
    return this.records().find((r) => r.studentId === me) ?? null;
  });

  readonly isEditCancelled = computed(() =>
    (this.editStatus() ?? '').toLowerCase().includes('cancel')
  );

  readonly isCancelled = computed(() => {
    const s = this.session();
    return s ? (s.status ?? '').toLowerCase().includes('cancel') : false;
  });

  /** Why this class was called off, where it was. */
  readonly cancellation = computed(() => {
    const s = this.session();
    return this.isCancelled() && s
      ? cancellationNote(s.cancellationCause, s.cancellationReason)
      : null;
  });

  /**
   * Off only because the group is on hold, rather than called off on its own.
   * Putting a group on hold cancels everything it still has booked, so a term
   * of pauses otherwise reads as a term of cancellations.
   */
  readonly onHold = computed(() => {
    const s = this.session();
    return isOnHold(s?.status, s?.groupStatus);
  });

  /**
   * Too early to take the register: the class starts more than half an hour
   * from now. The server refuses a register before then, so the page does too.
   * It used to mean "after today", which offered a register the server then
   * turned down all morning, and closed none of the ones it would refuse.
   */
  readonly isUpcoming = computed(() => {
    const s = this.session();
    return !!s && registerNotYetOpen(s.startsAt, this.now());
  });

  /**
   * A day after the class, a register is late. That is a measurement, not a
   * lock: the server takes a late register from the instructor who taught the
   * class (AttendanceService.WhyCannotEditAsync has no time check) and records
   * it as late.
   */
  readonly isPastWindow = computed(() => {
    const s = this.session();
    if (!s) return false;
    const elapsed = Date.now() - new Date(s.startsAt).getTime();
    return elapsed > 24 * 60 * 60 * 1000;
  });

  /**
   * Who may take this register, as the server decides it: operations, or the
   * instructor who taught the class, however late.
   *
   * It used to close to the instructor after a day, copying a lock the server
   * had already dropped: a forgotten register could then only be filled in by
   * operations, and when they did not get to it, nobody did.
   */
  readonly canTakeRegister = computed(() => {
    if (this.canEdit()) return true;
    const s = this.session();
    return !!s && this.isInstructor() && s.instructorId === this.auth.getUserId();
  });

  readonly isLocked = computed(() => !this.canTakeRegister());

  readonly isAttendanceDisabled = computed(() => {
    return this.isUpcoming() || this.isCancelled() || this.isLocked();
  });

  /** A register taken after the window: allowed, and recorded as late. */
  readonly isLateEntry = computed(() => this.isPastWindow() && this.canTakeRegister());

  readonly presentCount = computed(() => this.countByStatus('Present'));
  readonly absentCount = computed(() => this.countByStatus('Absent'));
  readonly lateCount = computed(() => this.countByStatus('Late'));
  readonly excusedCount = computed(() => this.countByStatus('Excused'));
  readonly pendingCount = computed(() => this.countByStatus('Pending'));
  readonly totalCount = computed(() => this.records().length);

  readonly presentRate = computed(() => {
    const total = this.totalCount();
    if (total === 0) return 0;
    return Math.round((this.presentCount() / total) * 100);
  });

  readonly filteredRecords = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    const filter = this.rosterStatusFilter();
    return this.records().filter((r) => {
      const matchesSearch =
        !q || r.studentName.toLowerCase().includes(q) || r.studentEmail.toLowerCase().includes(q);
      const matchesStatus = filter === 'all' || r.status === filter;
      return matchesSearch && matchesStatus;
    });
  });

  /**
   * Whether this page may take a child off the group's roll. Admin only, as the
   * server is (`GroupsController.RemoveStudentFromGroup`), and only where the
   * class belongs to a group at all -- a trial or a makeup hangs its students
   * off the session itself, so there is no membership to end.
   *
   * Deliberately not tied to `isAttendanceDisabled`: a child who has stopped
   * coming is usually noticed on a class that is already over.
   */
  readonly canRemoveStudents = computed(() => this.canEdit() && !!this.session()?.groupId);

  /** The child being taken off, so only their own button spins. */
  readonly removingStudentId = signal<number | null>(null);

  /**
   * Takes a child off the group from today.
   *
   * The server ends the membership rather than deleting it
   * (`GroupStudent.LeftAt`), so attendance already marked, reports and
   * certificates all stay as they are and only later registers lose them.
   * The wording says so, because "remove" reads like a deletion.
   *
   * The row is dropped here rather than by reloading the page: an operator
   * part-way through a register would otherwise lose every mark they had typed
   * for everybody else.
   */
  async removeStudentFromGroup(record: StudentAttendanceRecord): Promise<void> {
    const session = this.session();
    const groupId = session?.groupId;
    if (!groupId || !this.canRemoveStudents() || this.removingStudentId() !== null) return;

    const confirmed = await this.confirm.ask({
      header: `Take ${record.studentName} off ${session?.groupName || 'this group'}?`,
      message:
        'They come off the roll from today, so this class and every later one stops ' +
        'expecting them. Attendance already marked, their reports and their certificate ' +
        'stay exactly as they are -- nothing already recorded is deleted. They can be ' +
        'added back from the group page.',
      acceptLabel: 'Take them off',
      rejectLabel: 'Keep them on',
      danger: true,
    });
    if (!confirmed) return;

    this.removingStudentId.set(record.studentId);
    this.lms.removeStudentFromGroup(groupId, record.studentId).subscribe({
      next: () => {
        this.removingStudentId.set(null);
        this.records.update((rs) => rs.filter((r) => r.studentId !== record.studentId));
        this.savedRecords = this.savedRecords.filter((r) => r.studentId !== record.studentId);
        this.notify.showSuccess(`${record.studentName} is off the roll from today.`);
      },
      // The error interceptor has already said so.
      error: () => this.removingStudentId.set(null),
    });
  }

  /**
   * A class with no group behind it -- a trial, a recap, a make-up -- keeps its
   * own roll: who is on it is simply who has a row. A class that belongs to a
   * group reads its roll off the group, so it is changed there instead.
   */
  readonly keepsOwnRoll = computed(() => {
    const session = this.session();
    return !!session && !session.groupId;
  });

  /** Operations may put children on such a class and take them off again. */
  readonly canEditRoll = computed(() => this.canEdit() && this.keepsOwnRoll());

  /** Every child on the books, for the picker. Loaded once, when first needed. */
  readonly allStudents = signal<User[]>([]);
  readonly showRollPicker = signal(false);
  readonly addingStudent = signal(false);
  readonly removingFromRoll = signal<number | null>(null);

  /** Who is on this class already, so the picker does not offer them again. */
  readonly rollStudentIds = computed(() => this.records().map((r) => r.studentId));

  private loadStudentsForPicker(): void {
    if (this.allStudents().length > 0) return;
    this.lms
      .getStudents()
      .pipe(catchError(() => of([] as User[])))
      .subscribe((students) => this.allStudents.set(students));
  }

  openRollPicker(): void {
    this.loadStudentsForPicker();
    this.showRollPicker.set(true);
  }

  addStudentsToSession(ids: number[]): void {
    const sessionId = this.session()?.id;
    if (!sessionId || ids.length === 0 || this.addingStudent()) return;

    this.addingStudent.set(true);
    this.lms.addSessionStudents(sessionId, ids).subscribe({
      next: (detail) => {
        this.addingStudent.set(false);
        this.showRollPicker.set(false);
        this.mergeRoll(detail);
        this.notify.showSuccess(
          ids.length === 1
            ? `${this.nameOf(ids[0])} is on this class, and nobody has marked them yet.`
            : `${ids.length} students are on this class, and nobody has marked them yet.`
        );
      },
      // The error interceptor has already said so.
      error: () => this.addingStudent.set(false),
    });
  }

  private nameOf(studentId: number): string {
    return this.allStudents().find((s) => s.id === studentId)?.name ?? 'They';
  }

  async removeStudentFromSession(record: StudentAttendanceRecord): Promise<void> {
    const sessionId = this.session()?.id;
    if (!sessionId || !this.canEditRoll() || this.removingFromRoll() !== null) return;

    // The server refuses a marked child outright. Saying so here means the
    // person is not sent to a refusal they could have been told about.
    if (record.status !== 'Pending') {
      this.notify.showError(
        `${record.studentName} has been marked for this class, and that record is kept ` +
          'nowhere else. Change the mark on the register if it is wrong.'
      );
      return;
    }

    const confirmed = await this.confirm.ask({
      header: `Take ${record.studentName} off this class?`,
      message:
        'Nobody has marked them, so nothing is recorded about whether they came. ' +
        'They can be put back on at any time.',
      acceptLabel: 'Take them off',
      rejectLabel: 'Keep them on',
      danger: true,
    });
    if (!confirmed) return;

    this.removingFromRoll.set(record.studentId);
    this.lms.removeSessionStudent(sessionId, record.studentId).subscribe({
      next: (detail) => {
        this.removingFromRoll.set(null);
        this.mergeRoll(detail);
        this.notify.showSuccess(`${record.studentName} is off this class.`);
      },
      error: () => this.removingFromRoll.set(null),
    });
  }

  /**
   * The roll as the server now has it, with anything typed into the register
   * and not yet saved left alone. Rebuilding wholesale would drop a half-taken
   * register because somebody added a child to the class.
   */
  private mergeRoll(detail: ScheduleSession): void {
    const roll = detail.attendances || [];
    const kept = new Map(this.records().map((r) => [r.studentId, r]));
    const saved = new Map(this.savedRecords.map((r) => [r.studentId, r]));

    this.records.set(roll.map((a) => kept.get(a.studentId) ?? rollRecord(a)));
    this.savedRecords = roll.map((a) => saved.get(a.studentId) ?? rollRecord(a));
  }

  /**
   * Candidates sitting in on this class before deciding whether to join. Empty
   * for anyone who cannot take this register: the server decides that, and a
   * refusal here just means there is nothing to show.
   */
  readonly trials = signal<Candidate[]>([]);

  private loadTrials(session: ScheduleSession): void {
    // Only the instructor teaching it and admin may look, and the server says
    // so too. Asking anyway would put a refusal in the log on every other view.
    const mine = session.instructorId === this.auth.getUserId();
    if (!mine && !this.canEdit()) {
      this.trials.set([]);
      return;
    }

    this.lms
      .getSessionTrials(session.id)
      .pipe(catchError(() => of([] as Candidate[])))
      .subscribe((trials) => this.trials.set(trials));
  }

  /** Whether a candidate came. Sales used to have to ring round and ask. */
  markTrial(candidate: Candidate, attended: boolean): void {
    const sessionId = this.session()?.id;
    if (!sessionId) return;

    this.lms.recordTrialAttendance(sessionId, candidate.id, attended).subscribe({
      next: (updated) =>
        this.trials.update((list) => list.map((c) => (c.id === updated.id ? updated : c))),
      error: () => undefined, // Already reported by the error interceptor.
    });
  }

  ngOnInit(): void {
    if (this.canEdit() && this.instructors().length === 0) {
      this.loadInstructors();
    }

    // Followed, not read once: moving from one class to another -- a link in
    // the bell, the back button -- reuses this page, which used to go on
    // showing the first class under the second one's address.
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = Number(params.get('id'));
      if (!id) {
        this.router.navigate(['/schedule']);
        return;
      }
      this.loadSession(id);
    });
  }

  retryLoad(): void {
    if (this.requestedId) this.loadSession(this.requestedId);
  }

  private loadSession(id: number): void {
    // Another class: nothing of the last one may show under its heading.
    if (this.session()?.id !== id) {
      this.session.set(null);
      this.records.set([]);
      this.savedRecords = [];
      this.trials.set([]);
      this.isEditing.set(false);
      this.showRollPicker.set(false);
      this.isDirty.set(false);
    }

    this.requestedId = id;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.lms
      .getSessionDetails(id)
      .pipe(this.sessionRequest.latest())
      .subscribe({
        next: (detail) => {
          this.loading.set(false);
          if (!detail) {
            // An empty answer was not reported by the interceptor, and used to
            // redirect without a word.
            this.notify.showError('That class could not be found.');
            this.router.navigate(['/schedule']);
            return;
          }
          this.session.set(detail);
          this.buildRecords(detail);
          this.loadTrials(detail);
          if (this.canEditRoll()) this.loadStudentsForPicker();
        },
        // Stays here, saying so, rather than sending them to the timetable:
        // the class is still the one they meant to open, and a dropped
        // connection is worth a second try.
        error: () => {
          this.loading.set(false);
          this.loadFailed.set(true);
        },
      });
  }

  private buildRecords(session: ScheduleSession): void {
    // The roster is the server's. A copy of every saved register used to be
    // kept in this browser and merged back in, which only ever added children
    // the server no longer listed -- ones who had left -- as "Student #12",
    // and the next save filed a mark for them.
    const recs = (session.attendances || []).map(rollRecord);
    this.records.set(recs);
    this.savedRecords = recs;
    this.isDirty.set(false);
  }

  /**
   * Marks typed into the register and not saved. Read by unsavedChangesGuard
   * before the route changes; leaving used to drop them without a word.
   */
  hasUnsavedChanges(): boolean {
    return this.isDirty() && !this.isAttendanceDisabled();
  }

  /** Closing or reloading the tab is outside the router, so the browser asks. */
  @HostListener('window:beforeunload', ['$event'])
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  countByStatus(status: StudentStatus): number {
    return this.records().filter((r) => r.status === status).length;
  }

  setStatus(record: StudentAttendanceRecord, status: StudentStatus): void {
    if (this.isAttendanceDisabled()) return;
    if (record.status === status) return;
    this.records.update((list) =>
      list.map((r) => (r.studentId === record.studentId ? { ...r, status } : r))
    );
    this.isDirty.set(true);
  }

  /**
   * Cycles a task or assignment mark between done, not done, and not asked.
   *
   * Three states rather than a checkbox, because a session with no task set is
   * not a room full of children who failed to do it, and the monthly report
   * counts only the classes where somebody answered.
   */
  cycleTask(record: StudentAttendanceRecord, which: 'task' | 'assignment'): void {
    if (this.isAttendanceDisabled()) return;

    const key = which === 'task' ? 'taskDone' : 'assignmentDone';
    const next = record[key] === true ? false : record[key] === false ? null : true;

    this.records.update((list) =>
      list.map((r) => (r.studentId === record.studentId ? { ...r, [key]: next } : r))
    );
    this.isDirty.set(true);
  }

  /** Marks the whole class done for a task or an assignment, in one press. */
  bulkSetTask(which: 'task' | 'assignment', done: boolean | null): void {
    if (this.isAttendanceDisabled()) return;

    const key = which === 'task' ? 'taskDone' : 'assignmentDone';
    this.records.update((list) => list.map((r) => ({ ...r, [key]: done })));
    this.isDirty.set(true);
  }

  bulkSetStatus(status: StudentStatus): void {
    if (this.isAttendanceDisabled()) return;
    this.records.update((list) => list.map((r) => ({ ...r, status })));
    this.isDirty.set(true);
  }

  resetChanges(): void {
    this.records.set(this.savedRecords);
    this.isDirty.set(false);
  }

  saveAttendance(): void {
    if (this.isAttendanceDisabled()) return;
    const s = this.session();
    if (!s) return;

    const recs = this.records();

    // Sent whole or not at all. The button is already disabled while anyone is
    // unmarked; this is the backstop, and it takes them to who is left.
    const bulkPayload = buildRegisterPayload(recs);
    if (!bulkPayload) {
      this.rosterStatusFilter.set('Pending');
      this.notify.showWarn('Mark everyone before saving the register.');
      return;
    }

    this.saving.set(true);

    // No per-student retry on failure. It used to resend the register one child
    // at a time after any error -- a refusal included -- which multiplied the
    // error by the size of the class and dropped the task and assignment marks.
    const sent = recs;
    this.lms.saveBulkAttendance(s.id, bulkPayload).subscribe({
      next: () => {
        // What was sent is now what the server has, and what Reset returns to.
        this.savedRecords = sent.map((r) => ({ ...r, isSaved: true }));
        this.finishSave(false);
      },
      error: () => this.finishSave(true),
    });
  }

  /**
   * Closes a save, honestly.
   *
   * A refused save used to be announced as "saved locally (server sync
   * pending)", and nothing ever synced: the register read as filed while the
   * school had no record of it. What was typed is still kept, but the page
   * stays dirty and says nothing was saved -- the error itself has already
   * been shown by the interceptor.
   */
  private finishSave(hasError: boolean): void {
    this.saving.set(false);
    this.isDirty.set(hasError);

    if (!hasError) {
      this.notify.showSuccess('Attendance saved successfully!');
      // Whatever this register settled comes off the outstanding-work list now.
      this.operations.registerSaved();
    }
  }

  formatTime(iso: string): string {
    return this.clock.time(iso);
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  formatDateTime(iso: string): string {
    return `${this.formatDate(iso)} at ${this.formatTime(iso)}`;
  }

  getStatusBadgeClass(status: string): string {
    const norm = (status ?? '').toLowerCase();
    if (norm.includes('completed')) return 'badge--completed';
    if (norm.includes('cancel')) return 'badge--cancelled';
    return 'badge--scheduled';
  }

  getRecordStatusClass(status: StudentStatus): string {
    switch (status) {
      case 'Present':
        return 'record-status--present';
      case 'Absent':
        return 'record-status--absent';
      case 'Late':
        return 'record-status--late';
      case 'Excused':
        return 'record-status--excused';
      default:
        return 'record-status--pending';
    }
  }

  initials(name: string): string {
    return (name || '')
      .split(' ')
      .map((p) => p[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  }

  // ── Edit Session CRUD ──────────────────────────────────────────────

  startEditing(): void {
    const s = this.session();
    if (!s) return;

    this.editInstructorId.set(s.instructorId ?? 0);
    this.editStatus.set(s.status ?? 'Scheduled');

    if (s.startsAt) {
      const d = new Date(s.startsAt);
      this.editDate.set(toIsoDate(d));
      this.editStartTime.set(
        `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
      );
    }
    if (s.endsAt) {
      const d = new Date(s.endsAt);
      this.editEndTime.set(
        `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
      );
    } else if (s.startsAt) {
      const endMs = new Date(s.startsAt).getTime() + (s.durationMinutes || 60) * 60 * 1000;
      const d = new Date(endMs);
      this.editEndTime.set(
        `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
      );
    }

    if (this.canEdit() && this.instructors().length === 0) {
      this.loadInstructors();
    }

    this.isEditing.set(true);
  }

  cancelEditing(): void {
    this.isEditing.set(false);
  }

  private loadInstructors(): void {
    this.lms.getInstructors().subscribe({
      next: (users) => {
        this.instructors.set(
          (users || []).filter(
            (u) => parseRole(u.role) === Role.Instructor || (u.role as any) === 'Instructor'
          )
        );
      },
      error: () => {},
    });
  }

  toggleEditCancelStatus(): void {
    const originalStatus = this.session()?.status ?? 'Scheduled';
    if (this.isEditCancelled()) {
      this.editStatus.set(
        originalStatus.toLowerCase().includes('cancel') ? 'Scheduled' : originalStatus
      );
    } else {
      this.editStatus.set('Cancelled');
    }
  }

  saveSessionChanges(): void {
    const s = this.session();
    if (!s) return;

    // Calling a class off goes through the cancel dialog, which asks why.
    if (isNewCancellation(s.status, this.editStatus())) {
      this.showCancelDialog.set(true);
      return;
    }

    if (this.editDate() && s.startsAt) {
      const originalDate = new Date(s.startsAt);
      const newDate = fromIsoDate(this.editDate()) ?? new Date(this.editDate());

      if (!isSameSchoolWeek(originalDate, newDate) && newDate > originalDate) {
        this.showFutureWeekConfirmModal.set(true);
        return;
      }
    }

    this.executeSessionSave();
  }

  confirmFutureWeekShift(): void {
    this.showFutureWeekConfirmModal.set(false);
    this.showCancelDialog.set(true);
  }

  applyForwardToRemaining = signal<boolean>(false);
  /**
   * Ticked by default: whoever moves a class and every one after it means to
   * move the group, and a weekly slot left at the old time brings that time
   * back when the next course is generated (PY-099, December 2026).
   */
  moveWeeklySlot = signal<boolean>(true);

  private executeSessionSave(): void {
    const s = this.session();
    if (!s) return;
    if (isNewCancellation(s.status, this.editStatus())) {
      this.showCancelDialog.set(true);
      return;
    }
    this.saving.set(true);

    let computedStartsAt = s.startsAt;
    let computedEndsAt = s.endsAt;
    let computedDurationMinutes = s.durationMinutes;

    if (this.editDate() && this.editStartTime()) {
      const [sHours, sMins] = this.editStartTime().split(':').map(Number);
      const startDateObj = fromIsoDate(this.editDate()) ?? new Date(this.editDate());
      startDateObj.setHours(sHours || 0, sMins || 0, 0, 0);
      computedStartsAt = startDateObj.toISOString();

      if (this.editEndTime()) {
        const [eHours, eMins] = this.editEndTime().split(':').map(Number);
        const endDateObj = fromIsoDate(this.editDate()) ?? new Date(this.editDate());
        endDateObj.setHours(eHours || 0, eMins || 0, 0, 0);
        computedEndsAt = endDateObj.toISOString();

        const diffMinutes = Math.round(
          (endDateObj.getTime() - startDateObj.getTime()) / (60 * 1000)
        );
        if (diffMinutes > 0) {
          computedDurationMinutes = diffMinutes;
        }
      }
    }

    const numericStatus = sessionStatusToApiEnum(this.editStatus());

    if (this.applyForwardToRemaining()) {
      this.lms
        .applySessionForward(s.id, {
          topic: s.topic || '',
          instructorId: this.editInstructorId() || s.instructorId || 0,
          startsAt: computedStartsAt,
          endsAt: computedEndsAt,
          location: s.location || '',
          status: numericStatus,
          updateGroupSchedule: this.moveWeeklySlot(),
        })
        .subscribe({
          next: (updated) => {
            this.saving.set(false);
            this.notify.showSuccess(
              'Session updated and changes applied forward to all remaining sessions!'
            );
            this.session.set({ ...s, ...updated });
            this.isEditing.set(false);
          },
          error: () => {
            this.saving.set(false);
          },
        });
    } else {
      const payload: UpdateSessionPayload = {
        topic: s.topic || '',
        instructorId: this.editInstructorId() || s.instructorId || 0,
        startsAt: computedStartsAt,
        endsAt: computedEndsAt,
        location: s.location || '',
        status: numericStatus,
      };

      this.lms.updateSession(s.id, payload).subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.notify.showSuccess('Session updated successfully!');
          const newInstructor = this.instructors().find((i) => i.id === this.editInstructorId());
          const merged: ScheduleSession = {
            ...s,
            ...updated,
            instructorId: this.editInstructorId(),
            instructorName: newInstructor?.name ?? s.instructorName,
            status: this.editStatus(),
            startsAt: computedStartsAt,
            endsAt: computedEndsAt,
            durationMinutes: computedDurationMinutes,
          };
          this.session.set(merged);
          this.isEditing.set(false);
        },
        // A refused change is not shown as made. This used to apply it on screen
        // and say "updated locally (server sync pending)", and nothing ever
        // synced, so staff acted on a class that had not moved. The form stays
        // open with what was typed; the interceptor has already said why.
        error: () => this.saving.set(false),
      });
    }
  }

  /**
   * Cancelling asks why first. The dialog collects the cause and the words to
   * go with it; this only sends what it was given.
   */
  cancelSession(payload: CancelSessionPayload): void {
    const s = this.session();
    if (!s) return;
    this.saving.set(true);

    this.lms.cancelAndShiftSession(s.id, payload).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.showCancelDialog.set(false);
        this.notify.showSuccess(
          payload.shiftUpcomingSchedule
            ? 'Class cancelled, and the rest of the course moved back a week.'
            : 'Class cancelled.'
        );
        this.session.set({ ...s, ...updated, status: 'Cancelled' });
        this.editStatus.set('Cancelled');
        this.isEditing.set(false);
      },
      error: () => this.saving.set(false),
    });
  }

  /**
   * Puts a cancelled class back on, for one that went ahead after all.
   *
   * Its own button rather than a status box. The box only existed inside the
   * edit form, and for a class that was already cancelled it read as "cancel
   * this class" with a faint "Undo" beside it -- the same thing it says when
   * somebody is about to cancel a live class, so the one state nobody could
   * find was the one they wanted.
   *
   * Sends the status and nothing else: the class is going ahead as it stood,
   * and any other change is a separate edit.
   *
   * Scheduled, not Completed, on purpose. Taking the register is what
   * completes a class, and the server only does that for one that is
   * Scheduled (AttendanceService.CompleteSessionIfScheduledAsync).
   */
  async restoreSession(): Promise<void> {
    const s = this.session();
    if (!s || !this.isCancelled() || this.saving()) return;

    const confirmed = await this.confirm.ask({
      header: 'Put this class back on?',
      message:
        'It goes back to scheduled, the register opens, and everyone on it is told ' +
        'it is going ahead after all. If cancelling it also moved the rest of the ' +
        'course back a week, that stays moved.',
      acceptLabel: 'Put it back on',
      rejectLabel: 'Leave it cancelled',
    });
    if (!confirmed) return;

    this.saving.set(true);
    this.lms
      .updateSession(s.id, {
        topic: s.topic || '',
        instructorId: s.instructorId || 0,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        location: s.location || '',
        status: SessionStatus.Scheduled,
      })
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.notify.showSuccess('The class is back on. Everyone on it has been told.');
          this.session.set({ ...s, ...updated, status: 'Scheduled' });
          this.editStatus.set('Scheduled');
        },
        error: () => this.saving.set(false),
      });
  }

  confirmDeleteSession(): void {
    const s = this.session();
    if (!s) return;
    this.deleting.set(true);
    this.lms.deleteSession(s.id).subscribe({
      next: (res) => {
        this.deleting.set(false);
        this.showDeleteModal.set(false);
        // A class with a register is kept and called off instead. Leaving for
        // the timetable would say it is gone when it is still there.
        if (deleteOutcome(res) === 'cancelled') {
          this.notify.showWarn(KEPT_AND_CANCELLED);
          this.session.set({ ...s, status: 'Cancelled' });
          this.editStatus.set('Cancelled');
          return;
        }
        this.notify.showSuccess('Session deleted successfully.');
        // The class is gone, and its unsaved marks with it: leave without the
        // "Leave without saving?" question, whose "Stay" would keep a page for
        // a class that no longer exists.
        this.isDirty.set(false);
        this.router.navigate(['/schedule']);
      },
      // A taught class with a register is refused (409) and its reason shown by
      // the error interceptor. The class is still here, so the page stays on it;
      // the dialog closes, since asking again would only be refused again.
      error: (err: unknown) => {
        this.deleting.set(false);
        if (err instanceof HttpErrorResponse && err.status === 409) {
          this.showDeleteModal.set(false);
        }
      },
    });
  }

  goBack(): void {
    this.router.navigate(['/schedule']);
  }

  goToAttendance(): void {
    const s = this.session();
    if (s) {
      this.router.navigate(['/attendance'], { queryParams: { sessionId: s.id } });
    }
  }
}
