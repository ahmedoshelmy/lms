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
import { InstructorDetails, InstructorStats } from '../../../core/interfaces/InstructorDetails';
import { latestRequest } from '../../../core/utils/latest-request';
import { LoadErrorComponent } from '../../../shared/components/load-error/load-error.component';
import { initials } from '../../../core/utils/initials.utils';
import { displayDate } from '../../../core/utils/date.utils';
import { getSessionSequence } from '../../../core/utils/session-code.utils';

@Component({
  selector: 'app-instructor-detail',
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
  ],
  templateUrl: './instructor-detail.component.html',
  styleUrl: './instructor-detail.component.scss',
})
export class InstructorDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly detailRequest = latestRequest();
  private readonly statsRequest = latestRequest();

  /** The page could not be loaded; shown instead of a blank page. */
  readonly loadFailed = signal(false);
  private router = inject(Router);
  private lmsService = inject(LmsService);
  private notify = inject(NotificationService);
  private auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);

  readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));

  instructorId = signal<number>(0);
  instructor = signal<InstructorDetails | null>(null);
  stats = signal<InstructorStats | null>(null);
  loading = signal<boolean>(true);

  activeTab = signal<'sessions' | 'groups' | 'upcoming'>('sessions');

  // Session filters
  sessionFilter = signal<'all' | 'completed' | 'scheduled' | 'cancelled'>('all');

  filteredSessions = computed(() => {
    const sessions = this.instructor()?.sessions || [];
    const filter = this.sessionFilter();
    if (filter === 'all') return sessions;
    return sessions.filter((s) => s.status.toLowerCase() === filter);
  });

  upcomingSessions = computed(() => {
    const now = new Date();
    return (this.instructor()?.sessions || []).filter(
      (s) => new Date(s.startsAt) > now && s.status !== 'Cancelled'
    );
  });

  sessionStats = computed(() => {
    const sessions = this.instructor()?.sessions || [];
    const now = new Date();
    const completed = sessions.filter((s) => s.status === 'Completed').length;
    const scheduled = sessions.filter(
      (s) => s.status === 'Scheduled' && new Date(s.startsAt) > now
    ).length;
    const cancelled = sessions.filter((s) => s.status === 'Cancelled').length;
    return { completed, scheduled, cancelled, total: sessions.length };
  });

  // Delete modal

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const idParam = params.get('id');
      if (idParam) {
        const id = parseInt(idParam, 10);
        if (!isNaN(id)) {
          this.instructorId.set(id);
          this.loadInstructorDetails(id);
          this.loadStats(id);
        }
      }
    });
  }

  loadInstructorDetails(id: number): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.lmsService
      .getInstructorDetails(id)
      .pipe(this.detailRequest.latest())
      .subscribe({
        next: (data) => {
          this.instructor.set(data);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.loadFailed.set(true);
        },
      });
  }

  loadStats(id: number): void {
    // Another instructor's figures must never show under this one's name, nor
    // stay up while theirs are on the way.
    this.stats.set(null);
    this.lmsService
      .getInstructorStats(id)
      .pipe(this.statsRequest.latest())
      .subscribe({
        next: (data) => this.stats.set(data),
        error: () => {},
      });
  }

  goBack(): void {
    this.router.navigate(['/instructors']);
  }

  async askToDelete(): Promise<void> {
    const inst = this.instructor();
    if (!inst) return;

    const confirmed = await this.confirm.ask({
      header: 'Confirm Delete',
      message:
        `Are you sure you want to delete ${inst.name}? This action cannot be undone. ` +
        'All assigned sessions and groups will be unlinked.',
      acceptLabel: 'Delete Instructor',
      rejectLabel: 'Cancel',
      danger: true,
    });
    if (!confirmed) return;

    this.lmsService.deleteUser(inst.id).subscribe({
      next: () => {
        this.notify.showSuccess(`Instructor ${inst.name} deleted.`);
        this.router.navigate(['/instructors']);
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

  formatHours(hours: number): string {
    if (hours < 1) return `${Math.round(hours * 60)}m`;
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }

  protected readonly getSessionSequence = getSessionSequence;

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

  getSessionStatusIcon(status: string): string {
    switch (status) {
      case 'Completed':
        return 'pi-check-circle';
      case 'Scheduled':
        return 'pi-calendar';
      case 'Cancelled':
        return 'pi-times-circle';
      default:
        return 'pi-circle';
    }
  }

  getGroupStatusCss(status: string): string {
    switch (status) {
      case 'Running':
        return 'bg-[color-mix(in_srgb,var(--color-success)_12%,transparent)] text-[var(--color-success-foreground)]';
      case 'Stopped':
        return 'bg-warning/10 text-warning-foreground';
      case 'Completed':
        return 'bg-info/10 text-info-foreground';
      default:
        return 'bg-text-muted/10 text-text-secondary';
    }
  }
}
