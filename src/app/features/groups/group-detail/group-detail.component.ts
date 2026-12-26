import {
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, of, switchMap } from 'rxjs';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { LmsService } from '../../../core/services/lms.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { Role, parseRole } from '../../../core/interfaces/Role';
import {
  CancelUpcomingSessionsPayload,
  GROUP_STATUS,
  GROUP_STATUS_OPTIONS,
  GenerateCustomSessionsPayload,
  GroupStudent,
  UpdateGroupPayload,
  UpdateGroupSchedulePayload,
} from '../../../core/interfaces/Group';
import { GroupCourse } from '../../../core/interfaces/GroupCourse';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { User } from '../../../core/interfaces/User';
import { Course } from '../../../core/interfaces/Course';
import { CourseLevel } from '../../../core/interfaces/CourseLevel';
import { GroupHistory } from '../../../core/interfaces/History';
import {
  SessionCodeSource,
  getSessionLabel,
  getSessionDisplayTopic,
} from '../../../core/utils/session-code.utils';
import { CertificateCandidate, CertificateStudentRef } from '../../../core/interfaces/Certificate';
import { CertificateService } from '../../../core/services/certificate.service';
import { CertificateDialogComponent } from '../../../shared/components/certificate-dialog/certificate-dialog.component';
import { ClockFormatService } from '../../../core/services/clock-format.service';
import { GroupDetail, GroupSummary, toGroupOptions } from '../../../core/interfaces/Group';
import {
  nextSessionNumber,
  progressPercent,
  sessionsTaught,
} from '../../../core/utils/course-progress.utils';
import { toIsoDate, todayIsoDate } from '../../../core/utils/date.utils';
import { latestRequest } from '../../../core/utils/latest-request';
import { formerlyLabel } from '../../../core/utils/group-names.utils';
import { RowKeys } from '../../../core/utils/row-keys';
import { LoadErrorComponent } from '../../../shared/components/load-error/load-error.component';
import { ariaSortFor } from '../../../core/utils/sort.utils';
import { CreateStudentsComponent } from '../../../shared/components/create-students/create-students.component';
import { LevelOfferComponent } from '../../payments/level-offer.component';
import { StudentPickerComponent } from '../../../shared/components/student-picker/student-picker.component';

const STATUS_CONFIG: Record<string, { label: string; css: string; icon: string }> = {
  Running: { label: 'Running', css: 'status-running', icon: 'pi-play-circle' },
  Stopped: { label: 'Stopped', css: 'status-stopped', icon: 'pi-pause-circle' },
  Completed: { label: 'Completed', css: 'status-completed', icon: 'pi-check-circle' },
  Archived: { label: 'Archived', css: 'status-archived', icon: 'pi-archive' },
};

@Component({
  selector: 'app-group-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LoadErrorComponent,
    FormsModule,
    ProgressSpinnerModule,
    ButtonModule,
    DialogModule,
    SelectModule,
    CertificateDialogComponent,
    CreateStudentsComponent,
    StudentPickerComponent,
    LevelOfferComponent,
  ],
  templateUrl: './group-detail.component.html',
  styleUrl: './group-detail.component.scss',
})
export class GroupDetailComponent implements OnInit {
  /** Templates cannot reach Math, and a count of what has been taught
   *  must not go negative for a course that has taught nothing yet. */
  readonly max = Math.max;

  // The shared progress rules, bound so the template can call them. Doing this
  // arithmetic inline is what let the groups list and this page disagree.
  readonly taught = sessionsTaught;
  readonly nextSession = nextSessionNumber;
  readonly progressOf = (course: GroupCourse): number => progressPercent([course]);

  /** "Formerly WD-095, WD-090" under the name of a group renamed for a new track. */
  readonly formerly = computed(() => formerlyLabel(this.group()?.formerNames));

  /**
   * What the Edit Student dialog offers for the group, said as what will
   * happen. It used to be "Assign Group", sent as a groupId the server never
   * read: choosing another group or none reported success and changed nothing.
   * Joining another group is an addition -- they stay in this one -- and
   * leaving this one is its own choice.
   */
  readonly editGroupOptions = computed(() => {
    const here = this.group();
    if (!here) return [];
    return [
      { id: here.id, label: `Stays in ${here.name}` },
      { id: GroupDetailComponent.LeaveGroup, label: `Leaves ${here.name}` },
      ...toGroupOptions(this.allGroups())
        .filter((option) => option.id !== here.id)
        .map((option) => ({
          id: option.id,
          label: `Also joins ${option.label}`,
          formerNamesText: option.formerNamesText,
        })),
    ];
  });

  /** The Edit Student dialog's choice for "take them off this group". */
  static readonly LeaveGroup = -1;

  // ── Moving several children to another group ─────────────────────────────

  readonly showMoveModal = signal(false);
  readonly moveTargetId = signal<number | null>(null);
  readonly movePicked = signal<number[]>([]);
  readonly moving = signal(false);

  /** This group's children, as the picker lists people. */
  readonly moveCandidates = computed<User[]>(() =>
    (this.group()?.students ?? []).map((s) => ({
      id: s.studentId,
      name: s.studentName,
      email: s.studentEmail,
      role: Role.Student,
    }))
  );

  /** Every other group, findable by a name it used to have. */
  readonly moveTargetOptions = computed(() => {
    const here = this.group();
    return toGroupOptions(this.allGroups()).filter((option) => option.id !== here?.id);
  });

  openMoveModal(): void {
    this.moveTargetId.set(null);
    this.movePicked.set([]);
    this.showMoveModal.set(true);
    this.lmsService.getGroupOptions().subscribe({
      next: (groups) => this.allGroups.set(groups || []),
      error: () => {},
    });
  }

  confirmMove(): void {
    const here = this.group();
    const target = this.moveTargetId();
    const ids = this.movePicked();
    if (!here || !target || ids.length === 0 || this.moving()) return;

    const targetName = this.allGroups().find((g) => g.id === target)?.name ?? 'the other group';
    this.moving.set(true);
    this.lmsService.moveStudentsToGroup(target, ids, here.id).subscribe({
      next: () => {
        this.moving.set(false);
        this.showMoveModal.set(false);
        this.notify.showSuccess(
          `${ids.length === 1 ? '1 student' : `${ids.length} students`} moved from ${here.name} to ${targetName}.`
        );
        this.loadGroupDetail(here.id);
      },
      // Nobody was moved; the interceptor has said why.
      error: () => this.moving.set(false),
    });
  }

  /** Times read as 16:30 or 4:30 pm, whichever the reader chose. */
  protected readonly clock = inject(ClockFormatService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly detailRequest = latestRequest();
  private readonly historyRequest = latestRequest();
  private readonly scheduleRequest = latestRequest();

  /** The page could not be loaded; shown instead of a blank page. */
  readonly loadFailed = signal(false);

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private lmsService = inject(LmsService);
  private notify = inject(NotificationService);
  private auth = inject(AuthService);
  private certificates = inject(CertificateService);
  private readonly confirm = inject(ConfirmService);

  readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));

  groupId = signal<number>(0);
  group = signal<GroupDetail | null>(null);
  loading = signal<boolean>(true);

  studentSearchQuery = signal<string>('');

  sessions = signal<ScheduleSession[]>([]);
  instructors = signal<User[]>([]);
  groupHistory = signal<GroupHistory | null>(null);
  courses = signal<Course[]>([]);
  courseLevels = signal<CourseLevel[]>([]);

  // Certificates
  showCertificateDialog = signal<boolean>(false);
  loadingCertificates = signal<boolean>(false);
  certificateCandidates = signal<CertificateCandidate[]>([]);

  /** Who a manually added certificate course can be issued to — the group roster. */
  readonly certificateStudents = computed<CertificateStudentRef[]>(() =>
    (this.group()?.students || []).map((student) => ({
      id: student.studentId,
      name: student.studentName,
      email: student.studentEmail,
    }))
  );

  /** Set once the group has moved up, to offer recording the new level for its children. */
  readonly offerLevelFor = signal<number | null>(null);

  // Promote Modal
  showPromoteModal = signal<boolean>(false);
  selectedTargetCourseId: number | null = null;
  promoting = signal<boolean>(false);

  // Add Course Modal
  showAddCourseModal = signal<boolean>(false);
  selectedCourseIdToAdd = signal<number | null>(null);
  addingCourse = signal<boolean>(false);

  // Regenerate Sessions
  regeneratingCourseId = signal<number | null>(null);
  groupCourseIdMap = computed(() => {
    const map = new Map<number, number>();
    const gh = this.groupHistory();
    if (gh?.courseHistory) {
      for (const ch of gh.courseHistory) {
        map.set(ch.courseId, ch.groupCourseId);
      }
    }
    return map;
  });
  availableCourses = computed(() => {
    const grp = this.group();
    if (!grp) return [];
    const existingIds = new Set(grp.courses.map((c) => c.courseLevelId || c.courseId));
    return this.courseLevels().filter((c) => !existingIds.has(c.id));
  });

  // Computed recommendation for next level
  recommendedNextLevel = computed(() => {
    const grp = this.group();
    const allLevels = this.courseLevels();
    if (!grp || !allLevels || allLevels.length === 0) return null;

    const assigned = grp.courses || [];
    if (assigned.length === 0) {
      const first = allLevels[0];
      return first ? { completedCourseTitle: 'Initial Setup', recommendedCourse: first } : null;
    }

    const highestAssigned = [...assigned].sort((a, b) => b.level - a.level)[0];
    if (!highestAssigned) return null;

    const nextLevelNum = highestAssigned.level + 1;
    const match = allLevels.find(
      (c) =>
        (c.topicName || '').toLowerCase() === (highestAssigned.topic || '').toLowerCase() &&
        c.level === nextLevelNum
    );

    return {
      completedCourseTitle: `${highestAssigned.title} (Level ${highestAssigned.level})`,
      recommendedCourse: match || null,
    };
  });

  // Unified Edit / Manage Modal Signals
  manageTab = signal<'overview' | 'curriculum' | 'schedule'>('overview');
  showEditModal = signal<boolean>(false);
  saving = signal<boolean>(false);
  formName = '';
  formStartDate = '';
  formEndDate = '';
  formInstructorId = 0;
  formStatus = 0;
  formLocation = '';
  editCourseItems = signal<
    {
      groupCourseId: number;
      courseLevelId: number;
      title: string;
      topic: string;
      level: number;
      totalSessions: number;
      sessionsTaught: number;
      isActive: boolean;
      status: string;
    }[]
  >([]);
  editScheduleSlots = signal<
    { dayOfWeek: string; startTime: string; endTime: string; location: string }[]
  >([]);
  editScheduleUpdateUpcoming = signal<boolean>(true);
  /** Keys for the course and slot rows being edited, which come and go. */
  readonly rowKeys = new RowKeys();
  newCourseLevelToAdd = signal<number | null>(null);

  statusOptions = GROUP_STATUS_OPTIONS;

  // Add Student Modal Signals
  showAddStudentModal = signal<boolean>(false);
  allSystemStudents = signal<User[]>([]);
  addingStudent = signal<boolean>(false);

  showEditStudentModal = signal<boolean>(false);
  selectedGroupStudent = signal<GroupStudent | null>(null);
  allGroups = signal<GroupSummary[]>([]);
  editFormName = signal<string>('');
  editFormEmail = signal<string>('');
  editFormGroupId = signal<number>(0);
  savingStudent = signal<boolean>(false);

  protected readonly Math = Math;

  // Single Unified Group Course Management Modal
  showManageCourseModal = signal<boolean>(false);
  selectedCourseForManagement = signal<GroupCourse | null>(null);
  manageCourseCurrentSession = signal<number>(0);
  manageCourseTotalSessions = signal<number>(12);
  manageCourseStatus = signal<string>('Active');
  manageCourseCustomStartDate = signal<string>('');
  manageCourseCustomCount = signal<number | null>(null);
  manageCourseIncludeToday = signal<boolean>(true);
  savingCourseManagement = signal<boolean>(false);

  // Custom Session Generation Modal
  showCustomGenerateModal = signal<boolean>(false);
  customGenerateGroupCourseId = signal<number>(0);
  customGenerateCourseTitle = signal<string>('');
  customGenerateCount = signal<number | null>(null);
  customGenerateStartDate = signal<string>('');
  customGenerateIncludeToday = signal<boolean>(true);
  generatingCustom = signal<boolean>(false);

  // Pause / Hold Group Modal Signals
  showHoldModal = signal<boolean>(false);
  holdMode = signal<'count' | 'untilDate' | 'indefinite'>('count');
  holdCount = signal<number>(1);
  holdUntilDate = signal<string>('');
  holdReason = signal<string>('Holiday / Vacation Break');
  submittingHold = signal<boolean>(false);

  // Edit Schedule Modal
  showEditScheduleModal = signal<boolean>(false);
  savingSchedule = signal<boolean>(false);

  /** Who is on the group now, so the picker does not offer them again. */
  currentStudentIds = computed(() => (this.group()?.students ?? []).map((s) => s.studentId));

  studentSortColumn = signal<string>('studentName');
  studentSortDirection = signal<'asc' | 'desc'>('asc');

  toggleStudentSort(col: string): void {
    if (this.studentSortColumn() === col) {
      this.studentSortDirection.set(this.studentSortDirection() === 'asc' ? 'desc' : 'asc');
    } else {
      this.studentSortColumn.set(col);
      this.studentSortDirection.set('asc');
    }
  }

  studentAriaSort(col: string) {
    return ariaSortFor(col, this.studentSortColumn(), this.studentSortDirection());
  }

  getStudentSortIcon(col: string): string {
    if (this.studentSortColumn() !== col)
      return 'pi-sort-alt text-[var(--color-text-muted)] opacity-40';
    return this.studentSortDirection() === 'asc'
      ? 'pi-sort-amount-up-alt text-[var(--color-secondary)] font-bold'
      : 'pi-sort-amount-down text-[var(--color-secondary)] font-bold';
  }

  filteredStudents = computed(() => {
    const q = this.studentSearchQuery().toLowerCase().trim();
    const grp = this.group();
    if (!grp || !grp.students) return [];

    const list = !q
      ? [...grp.students]
      : grp.students.filter(
          (s) =>
            s.studentName.toLowerCase().includes(q) ||
            s.studentEmail.toLowerCase().includes(q) ||
            s.studentId.toString().includes(q)
        );

    const col = this.studentSortColumn();
    const dir = this.studentSortDirection();

    return list.sort((a: any, b: any) => {
      let valA: any = a[col] || '';
      let valB: any = b[col] || '';

      if (col === 'joinedAt') {
        valA = a.joinedAt ? new Date(a.joinedAt).getTime() : 0;
        valB = b.joinedAt ? new Date(b.joinedAt).getTime() : 0;
      }

      if (typeof valA === 'number' && typeof valB === 'number') {
        return dir === 'asc' ? valA - valB : valB - valA;
      }
      const comp = valA
        .toString()
        .localeCompare(valB.toString(), undefined, { numeric: true, sensitivity: 'base' });
      return dir === 'asc' ? comp : -comp;
    });
  });

  groupSessions = computed(() => {
    const grp = this.group();
    if (!grp) return [];
    return this.sessions().filter((s) => s.groupId === grp.id);
  });

  overallProgressPercent = computed(() => progressPercent(this.group()?.courses));

  totalGroupSessionsCount = computed(() => {
    const grp = this.group();
    if (!grp || !grp.courses) return 0;
    return grp.courses.reduce((acc, c) => acc + (c.totalSessions || 0), 0);
  });

  // View Course Sessions Modal
  showCourseSessionsModal = signal<boolean>(false);
  selectedCourseForSessions = signal<GroupCourse | null>(null);
  courseSessions = computed(() => {
    const course = this.selectedCourseForSessions();
    if (!course) return [];
    return this.groupSessions().filter((s) => s.courseId === course.courseId);
  });

  /**
   * When the course's classes run from and to. The dialog used to pipe the
   * session list itself through `slice`, which printed "[object Object]".
   */
  readonly courseSessionRange = computed(() => {
    const times = this.courseSessions()
      .map((s) => new Date(s.startsAt).getTime())
      .filter((t) => Number.isFinite(t));
    if (!times.length) return null;
    return { first: new Date(Math.min(...times)), last: new Date(Math.max(...times)) };
  });

  // Add Course: selected course details preview
  selectedCourseToAddDetails = computed(() => {
    const id = this.selectedCourseIdToAdd();
    if (!id) return null;
    return this.courses().find((c) => c.id === id) || null;
  });

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const idParam = params.get('id');
      if (idParam) {
        const id = parseInt(idParam, 10);
        if (!isNaN(id)) {
          if (id !== this.groupId()) {
            this.sessions.set([]);
            this.scheduleFrom.set(
              GroupDetailComponent.weeksFromToday(-GroupDetailComponent.WeeksBack)
            );
            this.scheduleTo.set(
              GroupDetailComponent.weeksFromToday(GroupDetailComponent.WeeksAhead)
            );
          }
          this.groupId.set(id);
          this.loadGroupDetail(id);
          this.loadGroupHistory(id);
          this.loadScheduleSessions();
          this.loadCourses();
          if (this.isAdmin()) {
            this.loadInstructors();
          }
        }
      }
    });
  }

  loadGroupDetail(id: number): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.lmsService
      .getGroup(id)
      .pipe(this.detailRequest.latest())
      .subscribe({
        next: (data) => {
          this.group.set(data);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.loadFailed.set(true);
        },
      });
  }

  loadGroupHistory(id: number): void {
    this.lmsService
      .getGroupHistory(id)
      .pipe(this.historyRequest.latest())
      .subscribe({
        next: (data) => this.groupHistory.set(data),
        error: () => {},
      });
  }

  /**
   * The group as a write returned it. Every write to a group answers with the
   * whole group, exactly as GET /groups/{id} has it, so asking again straight
   * afterwards was a second request for what had just arrived. A read still in
   * flight is dropped, so it cannot land on top with the older copy.
   */
  private applyGroup(updated: GroupDetail | null | undefined): void {
    if (updated && updated.id === this.groupId()) {
      this.detailRequest.cancel();
      this.group.set(updated);
      this.loading.set(false);
      this.loadFailed.set(false);
    } else {
      this.loadGroupDetail(this.groupId());
    }
  }

  loadCourses(): void {
    this.lmsService.getCourseLevels().subscribe({
      next: (data) => {
        const levels = data || [];
        this.courseLevels.set(levels);
        this.courses.set(levels as any);
      },
      error: () => {},
    });
  }

  openPromoteDialog(): void {
    const rec = this.recommendedNextLevel();
    if (rec && rec.recommendedCourse) {
      this.selectedTargetCourseId = rec.recommendedCourse.id;
    } else {
      this.selectedTargetCourseId = null;
    }
    this.showPromoteModal.set(true);
  }

  confirmPromoteGroup(): void {
    const id = this.groupId();
    if (!id) return;
    this.promoting.set(true);

    this.lmsService
      .promoteGroupNextLevel(id, {
        targetCourseId: this.selectedTargetCourseId || undefined,
        autoGenerateSessions: true,
      })
      .subscribe({
        next: (updated) => {
          this.notify.showSuccess('Group promoted to next level!');
          this.showPromoteModal.set(false);
          this.promoting.set(false);
          this.applyGroup(updated);
          this.loadGroupHistory(id);
          this.loadScheduleSessions();
          this.offerLevelFor.set(id);
        },
        error: () => {
          this.promoting.set(false);
        },
      });
  }

  /**
   * Opens the certificate dialog for every student in the group.
   *
   * Resolves one candidate per student per completed course level, so a group
   * that finished two levels yields two pages per student. Selection and the
   * attendance override are handled inside the dialog.
   */
  openCertificateDialog(): void {
    const group = this.group();
    if (!group) return;

    this.certificateCandidates.set([]);
    this.loadingCertificates.set(true);
    this.showCertificateDialog.set(true);

    this.certificates.getCandidatesForGroup(group, this.groupHistory()).subscribe({
      next: (candidates) => {
        this.certificateCandidates.set(candidates);
        this.loadingCertificates.set(false);
      },
      error: () => {
        // errorInterceptor already surfaces the failure to the user.
        this.loadingCertificates.set(false);
      },
    });
  }

  openAddCourseDialog(): void {
    this.openAddCourseModal();
  }

  viewSessionDetails(sessionId: number): void {
    this.router.navigate(['/sessions', sessionId]);
  }

  openAddCourseModal(): void {
    this.selectedCourseIdToAdd.set(null);
    this.showAddCourseModal.set(true);
  }

  confirmAddCourse(): void {
    const id = this.groupId();
    const courseId = this.selectedCourseIdToAdd();
    if (!id || !courseId) return;

    this.addingCourse.set(true);
    this.lmsService.addCourseToGroup(id, courseId).subscribe({
      next: (group: GroupDetail) => {
        const addedCourse = group.courses?.find((c) => c.courseId === courseId);
        if (!addedCourse) {
          this.notify.showError('Course added but could not find group course entry.');
          this.addingCourse.set(false);
          this.showAddCourseModal.set(false);
          this.loadGroupDetail(id);
          return;
        }
        this.lmsService.generateGroupCourseSessions(addedCourse.id).subscribe({
          next: () => {
            this.notify.showSuccess('Course added and sessions generated!');
            this.addingCourse.set(false);
            this.showAddCourseModal.set(false);
            this.selectedCourseIdToAdd.set(null);
            this.loadGroupDetail(id);
            this.loadGroupHistory(id);
            this.loadScheduleSessions();
            // One queued behind the level they are on has not started yet.
            if (addedCourse.status === 'Active') this.offerLevelFor.set(id);
          },
          error: (err) => {
            this.notify.showWarn(
              'Course added but session generation failed: ' +
                (err.error?.message || err.message || 'Error')
            );
            this.addingCourse.set(false);
            this.showAddCourseModal.set(false);
            this.loadGroupDetail(id);
            this.loadGroupHistory(id);
          },
        });
      },
      error: () => {
        this.addingCourse.set(false);
      },
    });
  }

  /** How far back and ahead the class list reaches at first, in weeks. */
  static readonly WeeksBack = 8;
  static readonly WeeksAhead = 12;
  /** How much further each "earlier" or "later" press reaches. */
  static readonly WeeksMore = 12;

  /**
   * The stretch of the timetable the class list shows. It used to download
   * every class the group ever had or would have; a group two years old sent
   * them all on every visit, for a list nobody scrolls to the bottom of.
   */
  readonly scheduleFrom = signal<Date>(
    GroupDetailComponent.weeksFromToday(-GroupDetailComponent.WeeksBack)
  );
  readonly scheduleTo = signal<Date>(
    GroupDetailComponent.weeksFromToday(GroupDetailComponent.WeeksAhead)
  );
  readonly scheduleFailed = signal(false);

  /** Midnight today, moved by whole weeks, so the request is the same all day. */
  private static weeksFromToday(weeks: number): Date {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() + weeks * 7);
    return day;
  }

  showEarlierSessions(): void {
    this.scheduleFrom.update((from) => {
      const earlier = new Date(from);
      earlier.setDate(earlier.getDate() - GroupDetailComponent.WeeksMore * 7);
      return earlier;
    });
    this.loadScheduleSessions();
  }

  showLaterSessions(): void {
    this.scheduleTo.update((to) => {
      const later = new Date(to);
      later.setDate(later.getDate() + GroupDetailComponent.WeeksMore * 7);
      return later;
    });
    this.loadScheduleSessions();
  }

  loadScheduleSessions(): void {
    const groupId = this.groupId();
    if (!groupId) return;
    this.scheduleFailed.set(false);
    this.lmsService
      .getSchedule(this.scheduleFrom(), this.scheduleTo(), groupId)
      .pipe(this.scheduleRequest.latest())
      .subscribe({
        next: (data) => this.sessions.set(data || []),
        // Said, rather than shown as "No sessions generated yet".
        error: () => this.scheduleFailed.set(true),
      });
  }

  loadInstructors(): void {
    this.lmsService.getInstructors().subscribe({
      next: (data) => this.instructors.set(data || []),
      error: () => {},
    });
  }

  openEditModal(): void {
    const grp = this.group();
    if (!grp) return;
    this.formName = grp.name;
    this.formStartDate = grp.startDate ? grp.startDate.split('T')[0] : '';
    this.formEndDate = grp.endDate ? grp.endDate.split('T')[0] : '';
    this.formInstructorId = grp.defaultInstructorId || 0;
    this.formStatus = GROUP_STATUS[grp.status] ?? 0;
    // Never filled in for them. "MOA" used to appear here whenever a group had
    // no location, and saving the dialog for any other reason recorded it.
    this.formLocation = grp.location || '';

    // Populate editable courses
    const coursesToEdit = (grp.courses || []).map((c, idx) => ({
      groupCourseId: c.id,
      courseLevelId: c.courseLevelId || c.courseId,
      title: c.title || `Level ${c.level}`,
      topic: c.topic || '',
      level: c.level,
      totalSessions: c.totalSessions || c.sessionCount || 12,
      // Stored as the session owed next; shown as the count behind it.
      sessionsTaught: Math.max((c.currentSessionNumber || 0) - 1, 0),
      isActive: c.status === 'Active',
      status: c.status || (idx === 0 ? 'Active' : 'Pending'),
    }));
    this.editCourseItems.set(coursesToEdit);

    // Populate editable schedule slots
    const schedulesToEdit = (grp.schedules || []).map((s) => ({
      dayOfWeek: s.dayOfWeek || 'Saturday',
      startTime: s.startTime || '13:30',
      endTime: s.endTime || '15:00',
      location: s.location || grp.location || '',
    }));
    if (schedulesToEdit.length === 0) {
      schedulesToEdit.push({
        dayOfWeek: 'Saturday',
        startTime: '13:30',
        endTime: '15:00',
        location: grp.location || '',
      });
    }
    this.editScheduleSlots.set(schedulesToEdit);
    this.editScheduleUpdateUpcoming.set(true);
    this.newCourseLevelToAdd.set(null);
    this.manageTab.set('overview');
    this.showEditModal.set(true);
  }

  addCourseToUnifiedEdit(): void {
    const levelId = this.newCourseLevelToAdd();
    if (!levelId) return;
    const match = this.courseLevels().find((c) => c.id === levelId);
    if (!match) return;

    const existing = this.editCourseItems();
    const isFirst = existing.length === 0;
    this.editCourseItems.update((items) => [
      ...items,
      {
        groupCourseId: 0,
        courseLevelId: match.id,
        title: match.title || `Level ${match.level}`,
        topic: match.topicName || '',
        level: match.level,
        totalSessions: match.sessionCount || 12,
        sessionsTaught: 0,
        isActive: isFirst,
        status: isFirst ? 'Active' : 'Pending',
      },
    ]);
    this.newCourseLevelToAdd.set(null);
  }

  /**
   * A course added in this dialog and not yet saved just comes off the list. A
   * saved one goes through the removal dialog, which says how many classes and
   * registers go with it -- dropping it here and saving used to skip that.
   */
  removeCourseFromUnifiedEdit(index: number): void {
    const item = this.editCourseItems()[index];
    if (!item) return;

    if (!item.groupCourseId) {
      this.editCourseItems.update((items) => items.filter((_, i) => i !== index));
      return;
    }

    const saved = this.group()?.courses.find((c) => c.id === item.groupCourseId);
    if (saved) {
      void this.askToRemoveCourse(saved.courseId);
    }
  }

  setUnifiedActiveCourse(index: number): void {
    this.editCourseItems.update((items) =>
      items.map((item, i) =>
        this.rowKeys.carry(item, {
          ...item,
          isActive: i === index,
          status: i === index ? 'Active' : item.status === 'Active' ? 'Pending' : item.status,
        })
      )
    );
  }

  addScheduleSlotToUnifiedEdit(): void {
    this.editScheduleSlots.update((slots) => [
      ...slots,
      {
        dayOfWeek: 'Sunday',
        startTime: '15:00',
        endTime: '16:30',
        location: this.formLocation || '',
      },
    ]);
  }

  removeScheduleSlotFromUnifiedEdit(index: number): void {
    this.editScheduleSlots.update((slots) => slots.filter((_, i) => i !== index));
  }

  saveGroup(): void {
    const id = this.groupId();
    if (!id) return;
    // No end date is asked for: it is worked out from the group's last class,
    // and shown read-only. A group with no classes yet has none, and requiring
    // one left it impossible to save.
    if (!this.formName || !this.formStartDate || !this.formInstructorId) {
      this.notify.showError('Please fill in all required fields.');
      return;
    }

    this.saving.set(true);
    const payload: UpdateGroupPayload = {
      name: this.formName,
      startDate: this.formStartDate,
      // A group with no classes yet has no end date. The server refuses null
      // (a 400) and works the end out from the group's classes anyway, so the
      // start date stands in until there are some.
      endDate: this.formEndDate || this.formStartDate,
      defaultInstructorId: Number(this.formInstructorId),
      status: Number(this.formStatus),
      location: this.formLocation || undefined,
      schedules: this.editScheduleSlots().map((s) => ({
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        location: s.location || this.formLocation || undefined,
      })),
      courses: this.editCourseItems().map((c, idx) => ({
        groupCourseId: c.groupCourseId,
        courseLevelId: c.courseLevelId,
        orderIndex: idx,
        totalSessions: Number(c.totalSessions) || 12,
        currentSessionNumber: (Number(c.sessionsTaught) || 0) + 1,
        isActive: c.isActive,
        status: c.isActive ? ('Active' as any) : c.status,
      })),
      updateUpcomingSessions: this.editScheduleUpdateUpcoming(),
    };

    this.lmsService.updateGroup(id, payload).subscribe({
      next: (updated) => {
        this.notify.showSuccess('All group details, curriculum, and schedules saved!');
        this.saving.set(false);
        this.showEditModal.set(false);
        this.applyGroup(updated);
        // The schedule and the courses may have moved classes.
        this.loadScheduleSessions();
      },
      error: () => {
        this.saving.set(false);
      },
    });
  }

  openManageCourseModal(course: GroupCourse): void {
    this.selectedCourseForManagement.set(course);
    this.manageCourseCurrentSession.set(Math.max((course.currentSessionNumber || 0) - 1, 0));
    this.manageCourseTotalSessions.set(course.totalSessions || course.sessionCount || 12);
    this.manageCourseStatus.set(course.status || 'Active');
    this.manageCourseCustomStartDate.set(todayIsoDate());
    this.manageCourseCustomCount.set(null);
    this.manageCourseIncludeToday.set(true);
    this.showManageCourseModal.set(true);
  }

  saveManagedCourseDetails(): void {
    const course = this.selectedCourseForManagement();
    const grp = this.group();
    if (!course || !grp) return;

    this.savingCourseManagement.set(true);

    const payload: UpdateGroupPayload = {
      name: grp.name,
      startDate: grp.startDate ? grp.startDate.split('T')[0] : '',
      endDate: grp.endDate ? grp.endDate.split('T')[0] : '',
      defaultInstructorId: grp.defaultInstructorId,
      status: GROUP_STATUS[grp.status] ?? 0,
      // Sent even though this dialog cannot change it: a group posted without
      // one used to read as a group that had moved to nowhere, and the server
      // dutifully emptied the room out of every class still to come.
      location: grp.location || undefined,
      courses: [
        {
          groupCourseId: course.id,
          courseLevelId: course.courseLevelId || course.courseId,
          totalSessions: Number(this.manageCourseTotalSessions()) || 12,
          currentSessionNumber: (Number(this.manageCourseCurrentSession()) || 0) + 1,
          isActive: this.manageCourseStatus() === 'Active',
          status: this.manageCourseStatus() as any,
        },
      ],
    };

    this.lmsService.updateGroup(grp.id, payload).subscribe({
      next: (updated) => {
        this.notify.showSuccess(`Course settings for "${course.title}" updated.`);
        this.savingCourseManagement.set(false);
        this.showManageCourseModal.set(false);
        this.applyGroup(updated);
        this.loadScheduleSessions();
      },
      error: () => {
        this.savingCourseManagement.set(false);
      },
    });
  }

  generateCustomSessionsFromManagedModal(): void {
    const course = this.selectedCourseForManagement();
    if (!course) return;

    this.generatingCustom.set(true);

    const payload = {
      groupCourseId: course.id,
      count: this.manageCourseCustomCount() || undefined,
      startFromDate: this.manageCourseCustomStartDate() || undefined,
      includeTodayIfMatching: this.manageCourseIncludeToday(),
    };

    this.lmsService.generateCustomSessions(payload).subscribe({
      next: (res) => {
        this.notify.showSuccess(res.message || 'Custom sessions generated successfully.');
        this.generatingCustom.set(false);
        this.showManageCourseModal.set(false);
        this.loadGroupDetail(this.groupId());
        this.loadScheduleSessions();
      },
      error: () => {
        this.generatingCustom.set(false);
      },
    });
  }

  regenerateSessionsFromManagedModal(): void {
    const course = this.selectedCourseForManagement();
    if (!course) return;

    this.regeneratingCourseId.set(course.courseId);

    this.lmsService.generateGroupCourseSessions(course.id).subscribe({
      next: (res) => {
        this.notify.showSuccess(res.message || 'Sessions regenerated successfully.');
        this.regeneratingCourseId.set(null);
        this.showManageCourseModal.set(false);
        this.loadGroupDetail(this.groupId());
        this.loadScheduleSessions();
      },
      error: () => {
        this.regeneratingCourseId.set(null);
      },
    });
  }

  removeCourseFromManagedModal(): void {
    const course = this.selectedCourseForManagement();
    if (!course) return;
    this.showManageCourseModal.set(false);
    void this.askToRemoveCourse(course.courseId);
  }

  getStatusCss(status: string): string {
    return STATUS_CONFIG[status]?.css ?? 'status-archived';
  }

  getSessionLabel(s: SessionCodeSource): string {
    return getSessionLabel(s);
  }

  getSessionDisplayTopic(s: SessionCodeSource): string {
    return getSessionDisplayTopic(s);
  }

  openAddStudentModal(): void {
    this.lmsService.getStudents().subscribe({
      next: (users) => {
        const studentsOnly = (users || []).filter(
          (u) => parseRole(u.role) === Role.Student || (u.role as any) === 'Student'
        );
        this.allSystemStudents.set(studentsOnly);
        this.showAddStudentModal.set(true);
      },
      error: () => {},
    });
  }

  /** Creating brand-new children straight into this group. */
  showCreateManyModal = signal<boolean>(false);

  openCreateManyModal(): void {
    this.showCreateManyModal.set(true);
  }

  onStudentsCreated(): void {
    this.showCreateManyModal.set(false);
    const grp = this.group();
    if (grp) this.loadGroupDetail(grp.id);
  }

  confirmAddStudent(ids: number[]): void {
    const grp = this.group();
    if (ids.length === 0 || !grp) return;

    this.addingStudent.set(true);
    this.lmsService.addStudentsToGroup(grp.id, ids).subscribe({
      next: (updated) => {
        this.notify.showSuccess(
          ids.length === 1
            ? `Added 1 student to ${grp.name}`
            : `Added ${ids.length} students to ${grp.name}`
        );
        this.addingStudent.set(false);
        this.showAddStudentModal.set(false);
        this.applyGroup(updated);
      },
      error: () => {
        this.addingStudent.set(false);
      },
    });
  }

  // ─── Admin Student Management Methods ─────────────────────────────────────

  openStudentDetailsModal(s: GroupStudent): void {
    this.router.navigate(['/students', s.studentId]);
  }

  openEditStudentModal(s: GroupStudent): void {
    this.selectedGroupStudent.set(s);
    this.editFormName.set(s.studentName);
    this.editFormEmail.set(s.studentEmail);
    this.editFormGroupId.set(this.groupId());
    this.showEditStudentModal.set(true);

    // Only what choosing a group needs. A failure leaves the choices this
    // group offers (stay, leave), which is still a working dialog.
    this.lmsService.getGroupOptions().subscribe({
      next: (groups) => this.allGroups.set(groups || []),
      error: () => {},
    });
  }

  saveStudentChanges(): void {
    const s = this.selectedGroupStudent();
    const here = this.group();
    if (!s || !here) return;

    const name = this.editFormName().trim();
    const email = this.editFormEmail().trim();
    const choice = Number(this.editFormGroupId()) || here.id;

    if (!name || !email) {
      this.notify.showWarn('Please enter name and email.');
      return;
    }

    const renamed = name !== s.studentName || email !== s.studentEmail;
    const joining = choice !== here.id && choice !== GroupDetailComponent.LeaveGroup;
    const leaving = choice === GroupDetailComponent.LeaveGroup;
    const joinName = this.allGroups().find((g) => g.id === choice)?.name ?? 'the other group';

    if (!renamed && !joining && !leaving) {
      this.showEditStudentModal.set(false);
      return;
    }

    // Only what changed, and each change by the request that makes it. The
    // phone is left out of the update, which the server now leaves alone, so
    // it is no longer read first. The group is not sent with it: the server
    // never read it there.
    const update$: Observable<unknown> = renamed
      ? this.lmsService.updateUser(s.studentId, { name, email, role: Role.Student })
      : of(null);

    this.savingStudent.set(true);
    update$
      .pipe(
        switchMap(() =>
          leaving
            ? this.lmsService.removeStudentFromGroup(here.id, s.studentId)
            : joining
              ? this.lmsService
                  .addStudentsToGroup(choice, [s.studentId])
                  .pipe(switchMap(() => of(null)))
              : of(null)
        )
      )
      .subscribe({
        next: (updated) => {
          this.notify.showSuccess(
            leaving
              ? `${name} has left ${here.name}.`
              : joining
                ? `${name} has joined ${joinName}, and is still in ${here.name}.`
                : `Student ${name} updated.`
          );
          this.savingStudent.set(false);
          this.showEditStudentModal.set(false);
          if (updated) {
            this.applyGroup(updated as GroupDetail);
          } else {
            this.loadGroupDetail(here.id);
          }
        },
        // A rename that went through before a refused group change is kept;
        // reloading shows the roll as it really is.
        error: () => {
          this.savingStudent.set(false);
          if (renamed) this.loadGroupDetail(here.id);
        },
      });
  }

  async askToRemoveStudent(s: GroupStudent): Promise<void> {
    const confirmed = await this.confirm.ask({
      header: 'Remove Student from Group',
      message:
        `Are you sure you want to remove ${s.studentName} from ${this.group()?.name}? ` +
        'The student will be marked as "Left" but their account and attendance records will ' +
        'remain intact.',
      acceptLabel: 'Remove from Group',
      rejectLabel: 'Cancel',
      danger: true,
    });
    if (confirmed) this.removeStudent(s);
  }

  removeStudent(s: GroupStudent): void {
    this.lmsService.removeStudentFromGroup(this.groupId(), s.studentId).subscribe({
      next: (updated) => {
        this.notify.showSuccess(`${s.studentName} has been removed from ${this.group()?.name}.`);
        this.applyGroup(updated);
      },
    });
  }

  goBack(): void {
    this.router.navigate(['/groups']);
  }

  /**
   * Whether the people on this page can be opened. Student and instructor
   * pages are admin-only, and an instructor following these links used to land
   * on "Access denied".
   */
  readonly canOpenStudents = computed(() => this.auth.canAccess('students'));
  readonly canOpenInstructors = computed(() => this.auth.canAccess('instructors'));

  viewInstructor(instructorId: number): void {
    this.router.navigate(['/instructors', instructorId]);
  }

  openCourseSessionsModal(gc: GroupCourse): void {
    this.selectedCourseForSessions.set(gc);
    this.showCourseSessionsModal.set(true);
  }

  async askToRemoveCourse(courseId: number): Promise<void> {
    const grp = this.group();
    if (!grp) return;
    const course = grp.courses.find((c) => c.courseId === courseId);
    if (!course) return;

    // Every class the removal deletes, not only the ones still to come. A
    // course whose classes have all been cancelled has none still to come, and
    // counting only those was how WEB-011 came to show the button that cannot
    // work: the server refused all fourteen, eight times over.
    const classes = course.timetabledSessionCount ?? course.scheduledSessionCount;
    const taught = course.taughtSessionCount ?? 0;

    let message = `Are you sure you want to remove ${course.title} from this group?`;
    if (classes > 0) {
      message +=
        ` This course has ${classes} ${classes === 1 ? 'class' : 'classes'} on the timetable,` +
        ' cancelled ones included. Removing it deletes them.';
      if (taught > 0) {
        message +=
          ` ${taught} of them ${taught === 1 ? 'has' : 'have'} been taught, so the` +
          ` ${taught === 1 ? 'register' : 'registers'} taken` +
          ` ${taught === 1 ? 'for it goes' : 'for them go'} too.`;
      }
    }

    const confirmed = await this.confirm.ask({
      header: 'Remove Course from Group',
      message,
      acceptLabel: classes > 0 ? 'Remove & Delete Sessions' : 'Remove Course',
      rejectLabel: 'Cancel',
      danger: true,
    });
    if (confirmed) this.removeCourse(courseId, classes > 0);
  }

  removeCourse(courseId: number, forceDelete: boolean): void {
    const groupId = this.groupId();
    if (!groupId || !courseId) return;
    const removedGroupCourseId = this.group()?.courses.find((c) => c.courseId === courseId)?.id;

    this.lmsService.removeCourseFromGroup(groupId, courseId, forceDelete).subscribe({
      next: (updated) => {
        this.notify.showSuccess('Course removed from group.');
        // Asked for from the Manage Group dialog, which is still open behind.
        this.editCourseItems.update((items) =>
          items.filter((i) => !removedGroupCourseId || i.groupCourseId !== removedGroupCourseId)
        );
        this.applyGroup(updated);
        this.loadGroupHistory(groupId);
        this.loadScheduleSessions();
      },
    });
  }

  openCustomGenerateModal(gc: GroupCourse): void {
    const groupCourseId = this.groupCourseIdMap().get(gc.courseId) || 0;
    this.customGenerateGroupCourseId.set(groupCourseId);
    this.customGenerateCourseTitle.set(gc.title);
    this.customGenerateCount.set(gc.remainingSessions);
    this.customGenerateStartDate.set('');
    this.customGenerateIncludeToday.set(true);
    this.showCustomGenerateModal.set(true);
  }

  submitCustomGenerate(): void {
    const count = this.customGenerateCount();
    if (!count || count < 1) {
      this.notify.showError('Please enter a valid session count.');
      return;
    }

    this.generatingCustom.set(true);
    const payload: GenerateCustomSessionsPayload = {
      groupCourseId: this.customGenerateGroupCourseId(),
      count: count,
      startFromDate: this.customGenerateStartDate() || undefined,
      includeTodayIfMatching: this.customGenerateIncludeToday(),
    };

    this.lmsService.generateCustomSessions(payload).subscribe({
      next: () => {
        this.notify.showSuccess(`${count} sessions generated successfully.`);
        this.generatingCustom.set(false);
        this.showCustomGenerateModal.set(false);
        this.loadGroupDetail(this.groupId());
        this.loadGroupHistory(this.groupId());
        this.loadScheduleSessions();
      },
      error: () => {
        this.generatingCustom.set(false);
      },
    });
  }

  openEditScheduleModal(): void {
    const grp = this.group();
    if (!grp) return;

    const slots = (grp.schedules || []).map((s) => ({
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      location: s.location || '',
    }));

    if (slots.length === 0) {
      slots.push({ dayOfWeek: 'Sunday', startTime: '10:00', endTime: '12:00', location: '' });
    }

    this.editScheduleSlots.set(JSON.parse(JSON.stringify(slots)));
    this.editScheduleUpdateUpcoming.set(false);
    this.showEditScheduleModal.set(true);
  }

  addScheduleSlot(): void {
    this.editScheduleSlots.update((slots) => [
      ...slots,
      { dayOfWeek: 'Sunday', startTime: '10:00', endTime: '12:00', location: '' },
    ]);
  }

  removeScheduleSlot(index: number): void {
    this.editScheduleSlots.update((slots) => slots.filter((_, i) => i !== index));
  }

  updateSlotDayOfWeek(index: number, value: string): void {
    this.editScheduleSlots.update((slots) => {
      const copy = [...slots];
      copy[index] = this.rowKeys.carry(copy[index], { ...copy[index], dayOfWeek: value });
      return copy;
    });
  }

  updateSlotStartTime(index: number, value: string): void {
    this.editScheduleSlots.update((slots) => {
      const copy = [...slots];
      copy[index] = this.rowKeys.carry(copy[index], { ...copy[index], startTime: value });
      return copy;
    });
  }

  updateSlotEndTime(index: number, value: string): void {
    this.editScheduleSlots.update((slots) => {
      const copy = [...slots];
      copy[index] = this.rowKeys.carry(copy[index], { ...copy[index], endTime: value });
      return copy;
    });
  }

  updateSlotLocation(index: number, value: string): void {
    this.editScheduleSlots.update((slots) => {
      const copy = [...slots];
      copy[index] = this.rowKeys.carry(copy[index], { ...copy[index], location: value });
      return copy;
    });
  }

  saveSchedule(): void {
    const groupId = this.groupId();
    if (!groupId) return;

    const slots = this.editScheduleSlots();
    if (slots.length === 0) {
      this.notify.showError('At least one schedule slot is required.');
      return;
    }

    this.savingSchedule.set(true);
    const payload: UpdateGroupSchedulePayload = {
      schedules: slots.map((s) => ({
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        location: s.location || undefined,
      })),
      updateUpcomingSessions: this.editScheduleUpdateUpcoming(),
    };

    this.lmsService.updateGroupSchedule(groupId, payload).subscribe({
      next: (updated) => {
        this.notify.showSuccess('Schedule updated successfully.');
        this.savingSchedule.set(false);
        this.showEditScheduleModal.set(false);
        this.applyGroup(updated);
        this.loadScheduleSessions();
      },
      error: () => {
        this.savingSchedule.set(false);
      },
    });
  }

  // ─── Current Session Number Override (R3, R4, R5) ──────────────────────────

  // Hold / Pause Group Methods
  openHoldModal(): void {
    const twoWeeksLater = new Date();
    twoWeeksLater.setDate(twoWeeksLater.getDate() + 14);
    this.holdUntilDate.set(toIsoDate(twoWeeksLater));
    this.holdMode.set('count');
    this.holdCount.set(1);
    this.holdReason.set('Holiday / Vacation Break');
    this.showHoldModal.set(true);
  }

  closeHoldModal(): void {
    this.showHoldModal.set(false);
  }

  submitHoldGroup(): void {
    const groupData = this.group();
    if (!groupData) return;

    if (this.holdMode() === 'count' && (!this.holdCount() || this.holdCount() < 1)) {
      this.notify.showError('Please enter a valid session count (at least 1).');
      return;
    }

    if (this.holdMode() === 'untilDate' && !this.holdUntilDate()) {
      this.notify.showError('Please select a resume date.');
      return;
    }

    this.submittingHold.set(true);

    const payload: CancelUpcomingSessionsPayload = {
      reason: this.holdReason().trim() || 'Group Hold / Vacation',
    };

    if (this.holdMode() === 'count') {
      payload.count = Number(this.holdCount());
    } else if (this.holdMode() === 'untilDate') {
      payload.holdUntilDate = this.holdUntilDate();
    } else {
      payload.indefinite = true;
    }

    const indefinite = this.holdMode() === 'indefinite';

    this.lmsService.cancelUpcomingGroupSessions(groupData.id, payload).subscribe({
      next: (res) => {
        this.submittingHold.set(false);
        this.showHoldModal.set(false);

        // An open-ended hold schedules no replacements, so reporting
        // "0 substitutes scheduled" would read as a failure.
        this.notify.showSuccess(
          indefinite
            ? `${groupData.name} is stopped. ${res.cancelledCount} class(es) taken off the timetable — ` +
                `set the group Running again to put it back on the schedule.`
            : `Group held successfully: ${res.cancelledCount} session(s) paused, ${res.substitutesCreated} substitute(s) scheduled, and ${res.shiftedCount} future session(s) shifted forward.`
        );

        this.loadGroupDetail(groupData.id);
        this.loadGroupHistory(groupData.id);
        this.loadScheduleSessions();
      },
      error: () => {
        this.submittingHold.set(false);
      },
    });
  }
}
