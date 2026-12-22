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
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { LmsService } from '../../../core/services/lms.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { Role } from '../../../core/interfaces/Role';
import { StudentDetails } from '../../../core/interfaces/StudentDetails';
import { CertificateCandidate, CertificateStudentRef } from '../../../core/interfaces/Certificate';
import { CertificateService } from '../../../core/services/certificate.service';
import { CertificateDialogComponent } from '../../../shared/components/certificate-dialog/certificate-dialog.component';
import { FamilyAccessCardComponent } from './family-access-card.component';
import { StudentPaymentsComponent } from '../../payments/student-payments.component';
import { FamilyInvite } from '../../../core/interfaces/User';
import { GroupSummary, toGroupOptions } from '../../../core/interfaces/Group';
import { SelectModule } from 'primeng/select';
import { latestRequest } from '../../../core/utils/latest-request';
import { LoadErrorComponent } from '../../../shared/components/load-error/load-error.component';
import { initials } from '../../../core/utils/initials.utils';
import { displayDate } from '../../../core/utils/date.utils';

@Component({
  selector: 'app-student-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LoadErrorComponent,
    FormsModule,
    RouterLink,
    ProgressSpinnerModule,
    ButtonModule,
    DialogModule,
    SelectModule,
    CertificateDialogComponent,
    FamilyAccessCardComponent,
    StudentPaymentsComponent,
  ],
  templateUrl: './student-detail.component.html',
  styleUrl: './student-detail.component.scss',
})
export class StudentDetailComponent implements OnInit {
  /** Groups arranged for choosing between, searchable by name or instructor. */
  readonly groupOptions = computed(() => toGroupOptions(this.groups(), true));

  private route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly detailRequest = latestRequest();

  /** The page could not be loaded; shown instead of a blank page. */
  readonly loadFailed = signal(false);
  private router = inject(Router);
  private lmsService = inject(LmsService);
  private notify = inject(NotificationService);
  private auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);
  private certificates = inject(CertificateService);

  readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));

  studentId = signal<number>(0);
  student = signal<StudentDetails | null>(null);
  loading = signal<boolean>(true);
  groups = signal<GroupSummary[]>([]);

  activeTab = signal<'attendance' | 'groups' | 'upcoming'>('attendance');

  // Edit modal
  showEditModal = signal<boolean>(false);
  saving = signal<boolean>(false);
  formName = signal<string>('');
  formEmail = signal<string>('');
  formPhone = signal<string>('');
  formGroupId = signal<number>(0);

  // Delete modal

  // Certificates
  showCertificateDialog = signal<boolean>(false);
  loadingCertificates = signal<boolean>(false);
  certificateCandidates = signal<CertificateCandidate[]>([]);

  /** Who a manually added certificate course can be issued to — just this student. */
  readonly certificateStudents = computed<CertificateStudentRef[]>(() => {
    const student = this.student();
    return student ? [{ id: student.id, name: student.name, email: student.email }] : [];
  });

  // Attendance stats
  attendanceStats = computed(() => {
    const records = this.student()?.attendanceHistory || [];
    const total = records.length;
    const present = records.filter((r) => r.attendanceStatus === 'Present').length;
    const late = records.filter((r) => r.attendanceStatus === 'Late').length;
    const absent = records.filter((r) => r.attendanceStatus === 'Absent').length;
    const excused = records.filter((r) => r.attendanceStatus === 'Excused').length;
    const attendanceRate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { total, present, late, absent, excused, attendanceRate };
  });

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const idParam = params.get('id');
      if (idParam) {
        const id = parseInt(idParam, 10);
        if (!isNaN(id)) {
          this.studentId.set(id);
          this.loadStudentDetails(id);
          this.loadGroups();
        }
      }
    });
  }

  loadStudentDetails(id: number): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.lmsService
      .getStudentDetails(id)
      .pipe(this.detailRequest.latest())
      .subscribe({
        next: (data) => {
          this.student.set(data);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.loadFailed.set(true);
        },
      });
  }

  loadGroups(): void {
    // Only what the group picker needs, not every group with its roll.
    this.lmsService.getGroupOptions().subscribe({
      next: (data) => this.groups.set(data || []),
      error: () => {},
    });
  }

  /** The groups they are in now. A child may be learning two things at once. */
  readonly currentGroups = computed(() =>
    (this.student()?.groupHistory ?? []).filter((g) => !g.leftAt)
  );

  /** Shows the new link's state without reloading the page and losing the link. */
  onInvited(invite: FamilyInvite): void {
    this.student.update((s) =>
      s
        ? {
            ...s,
            familyAccess: 'Invited',
            invitedAt: new Date().toISOString(),
            inviteExpiresAt: invite.expiresAt,
          }
        : s
    );
  }

  goBack(): void {
    this.router.navigate(['/students']);
  }

  openEditModal(): void {
    const s = this.student();
    if (!s) return;
    this.formName.set(s.name);
    this.formEmail.set(s.email || '');
    this.formPhone.set(s.phone || '');
    // Blank: picking a group here adds a place rather than replacing one.
    this.formGroupId.set(0);
    this.showEditModal.set(true);
  }

  saveStudent(): void {
    const s = this.student();
    if (!s) return;

    const name = this.formName().trim();
    const email = this.formEmail().trim();
    const phone = this.formPhone().trim();
    const groupId = this.formGroupId() || undefined;

    if (!name) {
      this.notify.showWarn('Please enter student name.');
      return;
    }

    this.saving.set(true);
    this.lmsService
      .updateUser(s.id, {
        name,
        // Emptied on purpose: null clears it. Left out, the server keeps what
        // it has ("" it refuses).
        email: email || null,
        phone: phone || null,
        role: Role.Student,
        groupId,
      })
      .subscribe({
        next: () => {
          this.notify.showSuccess('Student updated successfully.');
          this.saving.set(false);
          this.showEditModal.set(false);
          this.loadStudentDetails(s.id);
        },
        error: () => {
          this.saving.set(false);
        },
      });
  }

  /**
   * Opens the certificate dialog and resolves which completed course levels
   * this student qualifies for. Candidates are recomputed on every open so a
   * freshly marked attendance record is reflected without a page reload.
   */
  openCertificateDialog(): void {
    const student = this.student();
    if (!student) return;

    this.certificateCandidates.set([]);
    this.loadingCertificates.set(true);
    this.showCertificateDialog.set(true);

    this.certificates.getCandidatesForStudent(student).subscribe({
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

  async askToDelete(): Promise<void> {
    const s = this.student();
    if (!s) return;

    const confirmed = await this.confirm.ask({
      header: 'Confirm Delete',
      message:
        `Are you sure you want to delete ${s.name}? This action cannot be undone. ` +
        'All attendance records will be permanently removed.',
      acceptLabel: 'Delete Student',
      rejectLabel: 'Cancel',
      danger: true,
    });
    if (!confirmed) return;

    this.lmsService.deleteUser(s.id).subscribe({
      next: () => {
        this.notify.showSuccess(`Student ${s.name} deleted.`);
        this.router.navigate(['/students']);
      },
    });
  }

  initials(name: string): string {
    return initials(name);
  }

  formatDateTime(iso?: string): string {
    if (!iso) return '—';
    return displayDate(iso, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  formatDate(iso?: string): string {
    if (!iso) return '—';
    return displayDate(iso, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  getAttendanceStatusCss(status: string): string {
    switch (status) {
      case 'Present':
        return 'bg-[color-mix(in_srgb,var(--color-success)_12%,transparent)] text-[var(--color-success-foreground)]';
      case 'Late':
        return 'bg-warning/10 text-warning-foreground';
      case 'Absent':
        return 'bg-[color-mix(in_srgb,var(--color-error)_12%,transparent)] text-[var(--color-error-foreground)]';
      case 'Excused':
        return 'bg-info/10 text-info-foreground';
      default:
        return 'bg-text-muted/10 text-text-secondary';
    }
  }

  getAttendanceIcon(status: string): string {
    switch (status) {
      case 'Present':
        return 'pi-check-circle';
      case 'Late':
        return 'pi-clock';
      case 'Absent':
        return 'pi-times-circle';
      case 'Excused':
        return 'pi-info-circle';
      default:
        return 'pi-circle';
    }
  }

  getSessionStatusCss(status: string): string {
    switch (status) {
      case 'Completed':
        return 'bg-[color-mix(in_srgb,var(--color-success)_12%,transparent)] text-[var(--color-success-foreground)]';
      case 'Scheduled':
        return 'bg-info/10 text-info-foreground';
      case 'Cancelled':
        return 'bg-[color-mix(in_srgb,var(--color-error)_12%,transparent)] text-[var(--color-error-foreground)]';
      default:
        return 'bg-text-muted/10 text-text-secondary';
    }
  }
}
