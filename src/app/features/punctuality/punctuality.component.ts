import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { InstructorLateness, TodayClass, TodayClassState } from '../../core/interfaces/CheckIn';
import { ClockFormatService } from '../../core/services/clock-format.service';
import { LmsService } from '../../core/services/lms.service';
import { GRACE_MINUTES, bandLabel, monthParam } from '../../core/utils/check-in.utils';
import { displayDate } from '../../core/utils/date.utils';
import { monthLabel } from '../../core/utils/kpi.utils';
import { latestRequest } from '../../core/utils/latest-request';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { CheckInCodeComponent } from './check-in-code.component';

type Tab = 'today' | 'month' | 'code';

const STATE_LABELS: Record<TodayClassState, string> = {
  Upcoming: 'Upcoming',
  Due: 'Due now',
  LateNow: 'Not started, late',
  Started: 'Started',
  Late: 'Started late',
  NotRecorded: 'Not recorded',
};

/**
 * Who has started their classes today, each instructor's month, and the code
 * for the front desk. The month measures late arrivals, not late classes: a
 * second class straight after the first is not a fresh chance to be late.
 */
@Component({
  selector: 'app-punctuality',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CheckInCodeComponent, LoadErrorComponent, RouterLink],
  templateUrl: './punctuality.component.html',
  styleUrl: './punctuality.component.scss',
})
export class PunctualityComponent implements OnInit {
  private readonly lms = inject(LmsService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly clock = inject(ClockFormatService);
  private readonly monthRequest = latestRequest();

  protected readonly grace = GRACE_MINUTES;
  readonly tab = signal<Tab>('today');

  readonly today = signal<TodayClass[]>([]);
  readonly todayLoading = signal(true);
  readonly todayFailed = signal(false);

  readonly month = signal(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  readonly lateness = signal<InstructorLateness[]>([]);
  readonly monthLoading = signal(false);
  readonly monthFailed = signal(false);
  readonly expanded = signal<number | null>(null);

  readonly monthName = computed(() => monthLabel(monthParam(this.month())));
  readonly isThisMonth = computed(() => {
    const now = new Date();
    const m = this.month();
    return m.getFullYear() === now.getFullYear() && m.getMonth() === now.getMonth();
  });
  readonly needsAttention = computed(
    () => this.today().filter((c) => c.state === 'LateNow' || c.state === 'NotRecorded').length
  );

  protected readonly stateLabel = (s: TodayClassState) => STATE_LABELS[s];
  protected readonly bandText = bandLabel;
  protected readonly day = (iso: string) =>
    displayDate(iso, { weekday: 'short', month: 'short', day: 'numeric' });

  ngOnInit(): void {
    this.loadToday();
    if (isPlatformBrowser(this.platformId)) {
      // Today's board keeps itself current while it is left open.
      const timer = setInterval(() => {
        if (this.tab() === 'today') this.loadToday(true);
      }, 60_000);
      this.destroyRef.onDestroy(() => clearInterval(timer));
    }
  }

  show(tab: Tab): void {
    this.tab.set(tab);
    if (tab === 'today') this.loadToday();
    if (tab === 'month' && !this.monthLoading() && this.lateness().length === 0) this.loadMonth();
  }

  loadToday(quietly = false): void {
    if (!quietly) this.todayLoading.set(true);
    this.todayFailed.set(false);
    this.lms.getTodayClasses().subscribe({
      next: (classes) => {
        this.today.set(classes);
        this.todayLoading.set(false);
      },
      error: () => {
        if (!quietly) this.todayFailed.set(true);
        this.todayLoading.set(false);
      },
    });
  }

  moveMonth(by: number): void {
    const m = this.month();
    this.month.set(new Date(m.getFullYear(), m.getMonth() + by, 1));
    this.expanded.set(null);
    this.loadMonth();
  }

  loadMonth(): void {
    this.monthLoading.set(true);
    this.monthFailed.set(false);
    this.lms
      .getLateness(monthParam(this.month()))
      .pipe(this.monthRequest.latest())
      .subscribe({
        next: (rows) => {
          this.lateness.set(rows);
          this.monthLoading.set(false);
        },
        error: () => {
          this.monthFailed.set(true);
          this.monthLoading.set(false);
        },
      });
  }

  toggle(instructorId: number): void {
    this.expanded.update((id) => (id === instructorId ? null : instructorId));
  }
}
