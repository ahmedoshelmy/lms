import {
  Component,
  OnInit,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { LmsService } from '../../core/services/lms.service';
import { NotificationService } from '../../core/services/notification.service';
import { AuthService } from '../../core/services/auth.service';
import { Role } from '../../core/interfaces/Role';
import { GroupHistory } from '../../core/interfaces/History';
import { ScheduleSession } from '../../core/interfaces/ScheduleSession';
import { Course } from '../../core/interfaces/Course';
import { ClockFormatService } from '../../core/services/clock-format.service';
import { latestRequest } from '../../core/utils/latest-request';
import { fromIsoDate, toIsoDate } from '../../core/utils/date.utils';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'app-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ProgressSpinnerModule,
    DialogModule,
    ButtonModule,
    LoadErrorComponent,
    RouterLink,
  ],
  templateUrl: './history.component.html',
  styleUrl: './history.component.scss',
})
export class HistoryComponent implements OnInit {
  /** Times read as 16:30 or 4:30 pm, whichever the reader chose. */
  protected readonly clock = inject(ClockFormatService);
  private readonly historyRequest = latestRequest();
  private lmsService = inject(LmsService);
  private notify = inject(NotificationService);
  private auth = inject(AuthService);

  readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));

  activeTab = signal<'groups' | 'sessions'>('groups');
  loading = signal(true);
  /** A failed load, said as such: it used to read "No ... records found". */
  readonly groupsFailed = signal(false);
  readonly sessionsFailed = signal(false);
  searchQuery = signal('');
  statusFilter = signal('All');
  groupFilter = signal<number | 'All'>('All');

  /** How far back the session log reaches at first, and each "earlier" step. */
  static readonly WindowDays = 90;

  /**
   * The first day of the session log, as "YYYY-MM-DD". Sent every time: the
   * server answers the last 90 days when it is left out, and the page should
   * say which days it is showing rather than leave that to a default.
   */
  readonly historyFrom = signal(
    HistoryComponent.daysBefore(new Date(), HistoryComponent.WindowDays)
  );

  private static daysBefore(date: Date, days: number): string {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate() - days);
    return toIsoDate(start);
  }

  groupsHistory = signal<GroupHistory[]>([]);
  sessionsHistory = signal<ScheduleSession[]>([]);
  courses = signal<Course[]>([]);

  // Promote Modal state
  readonly showPromoteModal = signal(false);
  selectedGroupHistory: GroupHistory | null = null;
  selectedTargetCourseId: number | null = null;
  readonly promoting = signal(false);

  ngOnInit(): void {
    this.loadData();
  }

  loadData(): void {
    this.loading.set(true);
    this.groupsFailed.set(false);

    this.lmsService.getCourses().subscribe({
      next: (courses) => this.courses.set(courses),
      error: () => {},
    });

    this.lmsService.getAllGroupsHistory().subscribe({
      next: (history) => {
        this.groupsHistory.set(history);
        this.loading.set(false);
      },
      error: () => {
        this.groupsFailed.set(true);
        this.loading.set(false);
      },
    });

    this.loadSessionsHistory();
  }

  loadSessionsHistory(): void {
    const filterObj: any = {};
    if (this.groupFilter() !== 'All') {
      filterObj.groupId = Number(this.groupFilter());
    }
    if (this.statusFilter() !== 'All') {
      filterObj.status = this.statusFilter();
    }
    filterObj.from = this.historyFrom();

    this.lmsService
      .getSessionHistory(filterObj)
      .pipe(this.historyRequest.latest())
      .subscribe({
        next: (sessions) => {
          this.sessionsFailed.set(false);
          this.sessionsHistory.set(sessions);
        },
        error: () => this.sessionsFailed.set(true),
      });
  }

  setTab(tab: 'groups' | 'sessions'): void {
    this.activeTab.set(tab);
    if (tab === 'sessions' && this.sessionsHistory().length === 0) {
      this.loadSessionsHistory();
    }
  }

  /** Reaches another 90 days further back. */
  showEarlier(): void {
    const from = fromIsoDate(this.historyFrom()) ?? new Date();
    this.historyFrom.set(HistoryComponent.daysBefore(from, HistoryComponent.WindowDays));
    this.loadSessionsHistory();
  }

  /** A day typed or picked in the "Since" box; anything that is not a date is ignored. */
  setHistoryFrom(value: string): void {
    if (!fromIsoDate(value) || value === this.historyFrom()) return;
    this.historyFrom.set(value);
    this.loadSessionsHistory();
  }

  onFilterChange(): void {
    if (this.activeTab() === 'sessions') {
      this.loadSessionsHistory();
    }
  }

  filteredGroupsHistory = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    return this.groupsHistory().filter((gh) => {
      const matchesSearch =
        !query ||
        gh.groupName.toLowerCase().includes(query) ||
        gh.defaultInstructorName.toLowerCase().includes(query) ||
        gh.courseHistory.some((c) => c.courseTitle.toLowerCase().includes(query));
      return matchesSearch;
    });
  });

  filteredSessionsHistory = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    return this.sessionsHistory().filter((s) => {
      const matchesSearch =
        !query ||
        s.groupName.toLowerCase().includes(query) ||
        s.courseTitle.toLowerCase().includes(query) ||
        s.topic.toLowerCase().includes(query) ||
        s.instructorName.toLowerCase().includes(query);
      return matchesSearch;
    });
  });

  openPromoteDialog(group: GroupHistory): void {
    this.selectedGroupHistory = group;
    // Pre-calculate recommended next course
    const lastCourse = group.courseHistory[group.courseHistory.length - 1];
    if (lastCourse) {
      const nextLevelStr = (parseInt(lastCourse.level, 10) + 1).toString();
      const recommended = this.courses().find(
        (c) => c.topic.toLowerCase() === lastCourse.topic.toLowerCase() && c.level === nextLevelStr
      );
      this.selectedTargetCourseId = recommended ? recommended.id : null;
    } else {
      this.selectedTargetCourseId = null;
    }
    this.showPromoteModal.set(true);
  }

  confirmPromote(): void {
    if (!this.selectedGroupHistory) return;
    this.promoting.set(true);

    this.lmsService
      .promoteGroupNextLevel(this.selectedGroupHistory.groupId, {
        targetCourseId: this.selectedTargetCourseId || undefined,
        autoGenerateSessions: true,
      })
      .subscribe({
        next: () => {
          this.notify.showSuccess(
            `Group ${this.selectedGroupHistory?.groupName} promoted to next level!`
          );
          this.showPromoteModal.set(false);
          this.promoting.set(false);
          this.loadData();
        },
        error: () => {
          this.promoting.set(false);
        },
      });
  }

  getStatusBadge(status: string): string {
    switch (status.toLowerCase()) {
      case 'completed':
        return 'badge-success';
      case 'cancelled':
        return 'badge-danger';
      case 'scheduled':
        return 'badge-primary';
      default:
        return 'badge-secondary';
    }
  }
}
