import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { InstructorLateness } from '../../core/interfaces/CheckIn';
import { ClockFormatService } from '../../core/services/clock-format.service';
import { LmsService } from '../../core/services/lms.service';
import { GRACE_MINUTES, bandLabel, monthParam } from '../../core/utils/check-in.utils';
import { displayDate } from '../../core/utils/date.utils';
import { monthLabel } from '../../core/utils/kpi.utils';

/**
 * An instructor's own punctuality this month, from their Start presses. For
 * information while everyone gets used to pressing Start: it is not part of
 * the KPI score.
 */
@Component({
  selector: 'app-my-punctuality',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  template: `
    <section
      class="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 flex flex-col gap-3"
      aria-labelledby="my-punctuality-title"
    >
      <div>
        <h2 id="my-punctuality-title" class="text-lg font-bold text-[var(--color-text-primary)]">
          Punctuality, {{ monthName }}
        </h2>
        <p class="text-xs text-[var(--color-text-muted)]">
          For your information; not part of your score yet. A start up to {{ grace }} minutes after
          the class time is on time, and only your first class of the day, after a break of over an
          hour, or at another branch counts as an arrival.
        </p>
      </div>
      @if (failed()) {
        <p class="text-sm text-[var(--color-text-muted)]">
          Could not load it.
          <button type="button" class="font-bold underline" (click)="load()">Try again</button>
        </p>
      } @else if (mine(); as m) {
        <dl class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="rounded-xl bg-[var(--color-surface-secondary)] p-3">
            <dt class="text-xs font-semibold text-[var(--color-text-muted)]">Late arrivals</dt>
            <dd class="text-xl font-extrabold text-[var(--color-text-primary)]">
              {{ m.lateArrivals }} of {{ m.arrivals }}
            </dd>
          </div>
          <div class="rounded-xl bg-[var(--color-surface-secondary)] p-3">
            <dt class="text-xs font-semibold text-[var(--color-text-muted)]">Minutes lost</dt>
            <dd class="text-xl font-extrabold text-[var(--color-text-primary)]">
              {{ m.minutesLost }}
            </dd>
          </div>
          <div class="rounded-xl bg-[var(--color-surface-secondary)] p-3">
            <dt class="text-xs font-semibold text-[var(--color-text-muted)]">Not started</dt>
            <dd class="text-xl font-extrabold text-[var(--color-text-primary)]">
              {{ m.notRecorded }}
            </dd>
          </div>
          <div class="rounded-xl bg-[var(--color-surface-secondary)] p-3">
            <dt class="text-xs font-semibold text-[var(--color-text-muted)]">Excused</dt>
            <dd class="text-xl font-extrabold text-[var(--color-text-primary)]">
              {{ m.excused }}
            </dd>
          </div>
        </dl>
        @if (m.notable.length) {
          <ul class="text-sm text-[var(--color-text-secondary)] flex flex-col gap-1">
            @for (n of m.notable; track n.sessionId) {
              <li>
                {{ day(n.startsAt) }} {{ clock.time(n.startsAt) }} · {{ n.title }} —
                {{ n.startedAt ? band(n.band, n.minutesLate) : 'not started' }}
                @if (n.excused) {
                  (excused)
                }
                @if (n.timetableClash) {
                  (tight move, not counted)
                }
              </li>
            }
          </ul>
        }
      } @else if (loaded()) {
        <p class="text-sm text-[var(--color-text-muted)]">No classes yet this month.</p>
      }
    </section>
  `,
})
export class MyPunctualityComponent implements OnInit {
  private readonly lms = inject(LmsService);
  protected readonly clock = inject(ClockFormatService);

  protected readonly grace = GRACE_MINUTES;
  private readonly month = monthParam(new Date());
  protected readonly monthName = monthLabel(this.month);
  readonly mine = signal<InstructorLateness | null>(null);
  readonly loaded = signal(false);
  readonly failed = signal(false);

  protected readonly band = bandLabel;
  protected readonly day = (iso: string) =>
    displayDate(iso, { weekday: 'short', month: 'short', day: 'numeric' });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.failed.set(false);
    this.lms.getMyLateness(this.month).subscribe({
      next: (m) => {
        this.mine.set(m);
        this.loaded.set(true);
      },
      error: () => this.failed.set(true),
    });
  }
}
