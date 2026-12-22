import {
  Component,
  OnInit,
  computed,
  inject,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { StudentRecordService } from '../../core/services/student-record.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { CertificatePdfService } from '../../core/services/certificate-pdf.service';
import { evaluateCertificateEligibility } from '../../core/utils/certificate.utils';
import { fromIssuedCertificate } from '../../core/utils/certificate-record.utils';
import { FamilyCertificate } from '../../core/interfaces/Family';
import { LmsService } from '../../core/services/lms.service';
import { Role } from '../../core/interfaces/Role';
import {
  StudentAttendanceRecord,
  StudentCourse,
  StudentDetails,
  StudentGroup,
} from '../../core/interfaces/StudentDetails';
import { StudentSessionSummary } from '../../core/interfaces/SessionSyllabus';
import { sessionsTaught } from '../../core/utils/course-progress.utils';
import { isCancelledStatus } from '../../core/utils/session-slots.utils';
import { displayDate } from '../../core/utils/date.utils';

type Tab = 'progress' | 'attendance' | 'classes';

/** A course as this page shows it: the record, plus what it earns. */
interface CourseRow {
  course: StudentCourse;
  /** The group this course is taught in: its certificate names that group. */
  group: StudentGroup;
  groupName: string;
  instructorName: string;
  done: number;
  percent: number;
  attendanceRate: number;
  /** Whether the rules say it is earned, and why not when they do not. */
  earned: boolean;
  blockedBy: string[];
  /** The certificate the school issued for this course, if it has. */
  issued: FamilyCertificate | null;
}

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Everything a student has done, in one place: how far through the course they
 * are, whether they have been turning up, and what each class covered.
 *
 * All of it is read-only and scoped by the token, never by an id in the URL.
 * A certificate is offered once the school has issued it, exactly as the school
 * printed it; until then the page says what is still to come.
 */
@Component({
  selector: 'app-my-learning',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule, LoadErrorComponent],
  templateUrl: './my-learning.component.html',
  styleUrl: './my-learning.component.scss',
})
export class MyLearningComponent implements OnInit {
  private auth = inject(AuthService);
  private records = inject(StudentRecordService);
  private notify = inject(NotificationService);
  private pdf = inject(CertificatePdfService);
  private lms = inject(LmsService);

  readonly tab = signal<Tab>('progress');
  readonly loading = signal(true);
  readonly saving = signal(false);

  readonly record = signal<StudentDetails | null>(null);
  readonly summaries = signal<StudentSessionSummary[]>([]);
  /** The certificates the school has issued, from `GET /me/certificates`. */
  readonly issued = signal<FamilyCertificate[]>([]);

  /** The groups they are in now: a child may be learning two things at once. */
  readonly groups = computed(() => (this.record()?.groupHistory ?? []).filter((g) => !g.leftAt));

  /** The first of them; the page still needs to know whether there is any. */
  readonly group = computed(() => this.groups()[0] ?? null);

  /** "Python L1 – Sat · Mona and Robotics L2 · Ali", for the header. */
  readonly groupsLine = computed(() =>
    this.groups()
      .map((g) => (g.instructorName ? `${g.groupName} · ${g.instructorName}` : g.groupName))
      .join(' and ')
  );

  // ── Progress ─────────────────────────────────────────────────────────────

  /**
   * Every course the group has been assigned, finished or not, judged by the
   * same rules staff see. A course that is complete but poorly attended shows
   * why the certificate is not available rather than quietly omitting it.
   */
  readonly courses = computed<CourseRow[]>(() => {
    const attendance = this.record()?.attendanceHistory ?? [];

    // Every group they are in now. Only the first used to be shown, so a child
    // learning two things saw one -- and could not reach the other certificate.
    return this.groups().flatMap((group) =>
      group.courses.map((course) => {
        const eligibility = evaluateCertificateEligibility(
          attendance,
          course.title,
          group.groupName,
          course.totalSessions,
          course.isCompleted
        );

        const done = sessionsTaught(course);
        const issued =
          this.issued().find(
            (c) => c.groupId === group.groupId && sameText(c.courseTitle, course.title)
          ) ?? null;

        return {
          course,
          group,
          groupName: group.groupName,
          instructorName: group.instructorName ?? 'your instructor',
          done,
          percent: course.totalSessions
            ? Math.min(100, Math.round((done / course.totalSessions) * 100))
            : 0,
          attendanceRate: eligibility.attendanceRate,
          earned: eligibility.eligible,
          blockedBy: eligibility.reasons,
          issued,
        };
      })
    );
  });

  /** Issued certificates for courses not on the page: an old group's, or one added by hand. */
  readonly otherCertificates = computed(() => {
    const shown = new Set(
      this.courses()
        .map((row) => row.issued?.id)
        .filter((id): id is number => id !== undefined)
    );
    return this.issued().filter((c) => !shown.has(c.id));
  });

  // ── Attendance ───────────────────────────────────────────────────────────

  /** Cancelled classes are nobody's absence, so they are shown but not counted. */
  readonly attendance = computed(() =>
    [...(this.record()?.attendanceHistory ?? [])].sort(
      (a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime()
    )
  );

  private readonly counted = computed(() =>
    this.attendance().filter((a) => !isCancelledStatus(a.sessionStatus))
  );

  readonly attendedCount = computed(
    () => this.counted().filter((a) => ['Present', 'Late'].includes(a.attendanceStatus)).length
  );

  readonly attendanceRate = computed(() => {
    const total = this.counted().length;
    return total ? Math.round((this.attendedCount() / total) * 100) : null;
  });

  readonly missedCount = computed(
    () => this.counted().filter((a) => a.attendanceStatus === 'Absent').length
  );

  readonly lateCount = computed(
    () => this.counted().filter((a) => a.attendanceStatus === 'Late').length
  );

  // ── Classes ──────────────────────────────────────────────────────────────

  readonly writtenUp = computed(() =>
    this.summaries()
      .filter((s) => s.hasSummary && (s.parentSummary || s.content))
      .sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime())
  );

  /** The student's record could not be loaded; said, not shown as "no group". */
  readonly loadFailed = signal(false);
  /** The class write-ups could not be loaded; said, not shown as "nothing written up". */
  readonly summariesFailed = signal(false);

  ngOnInit(): void {
    this.load();
    this.loadSummaries();
    this.loadCertificates();
  }

  /**
   * Only a student has certificates to be given: the server answers by the
   * token, and an admin looking at this page has none of their own.
   */
  loadCertificates(): void {
    if (this.auth.currentUser()?.role !== Role.Student) return;
    this.lms.getMyCertificates().subscribe({
      next: (certificates) => this.issued.set(certificates ?? []),
      // Not fatal: the courses still show, and the button simply waits.
      error: () => this.issued.set([]),
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.records.record().subscribe({
      next: (record) => {
        this.record.set(record);
        this.loading.set(false);
      },
      // A failure used to read as "You are not in a group yet".
      error: () => {
        this.record.set(null);
        this.loading.set(false);
        this.loadFailed.set(true);
      },
    });
  }

  loadSummaries(): void {
    const id = this.auth.getUserId();
    if (!id) return;
    this.summariesFailed.set(false);
    this.records.summaries(id).subscribe({
      next: (summaries) => this.summaries.set(summaries ?? []),
      error: () => {
        this.summaries.set([]);
        this.summariesFailed.set(true);
      },
    });
  }

  /** Downloads a certificate the school issued, as the school printed it. */
  downloadCertificate(certificate: FamilyCertificate, groupName = ''): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.pdf
      .save([fromIssuedCertificate(certificate, groupName)])
      .then(() => this.notify.showSuccess('Your certificate has been downloaded.'))
      .catch(() => this.notify.showError('The certificate could not be built.'))
      .finally(() => this.saving.set(false));
  }

  statusClass(record: StudentAttendanceRecord): string {
    if (isCancelledStatus(record.sessionStatus)) return 'tag--off';
    return (
      {
        Present: 'tag--good',
        Late: 'tag--warn',
        Absent: 'tag--bad',
        Excused: 'tag--off',
      }[record.attendanceStatus] ?? 'tag--off'
    );
  }

  statusLabel(record: StudentAttendanceRecord): string {
    if (isCancelledStatus(record.sessionStatus)) return 'Cancelled';
    return record.attendanceStatus;
  }

  dateLabel(iso: string): string {
    return displayDate(iso, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}
