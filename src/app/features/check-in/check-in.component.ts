import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ScheduleSession } from '../../core/interfaces/ScheduleSession';
import { ClockFormatService } from '../../core/services/clock-format.service';
import { LmsService } from '../../core/services/lms.service';
import { codeFromFragment, startWindow } from '../../core/utils/check-in.utils';
import { getSessionDisplayTopic } from '../../core/utils/session-code.utils';
import { isCancelledStatus } from '../../core/utils/session-slots.utils';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { CheckInPanelComponent } from './check-in-panel.component';

/**
 * The instructor's classes that can be started or ended now. The admin's QR
 * code opens this page with the six digits in the link's fragment: with one
 * class open they start it at once, with more they are shown to type in.
 */
@Component({
  selector: 'app-check-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CheckInPanelComponent, LoadErrorComponent, RouterLink],
  template: `
    <div class="p-4 sm:p-6 lg:p-8 max-w-3xl mx-auto flex flex-col gap-4">
      <div>
        <h1 class="text-2xl font-extrabold text-[var(--color-text-primary)]">Start a class</h1>
        <p class="text-sm text-[var(--color-text-muted)] mt-1">
          Press Start when you begin teaching and End when you finish. Your phone’s location is
          checked once against the branch and not kept. Online classes start from anywhere.
        </p>
      </div>

      @if (code() && open().length > 1) {
        <p
          class="text-sm rounded-xl px-4 py-3 bg-[var(--color-info-background)] text-[var(--color-info-foreground)]"
        >
          The admin’s code is <strong class="tracking-widest">{{ code() }}</strong
          >. Use it on the class you are starting.
        </p>
      }

      @if (loading()) {
        <p class="text-sm text-[var(--color-text-muted)]">Loading your classes…</p>
      } @else if (loadFailed()) {
        <app-load-error title="Your classes could not be loaded" (retry)="load()" />
      } @else if (open().length === 0) {
        <div
          class="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-center"
        >
          <p class="font-bold text-[var(--color-text-primary)]">No class to start right now</p>
          <p class="text-sm text-[var(--color-text-muted)] mt-1">
            Start opens 15 minutes before a class.
            @if (next(); as n) {
              Your next one today is {{ topic(n) }} at {{ clock.time(n.startsAt) }}.
            }
          </p>
          <a
            routerLink="/schedule"
            class="inline-block mt-3 text-sm font-bold text-[var(--color-secondary)] underline"
            >Open my schedule</a
          >
        </div>
      } @else {
        @for (s of open(); track s.id) {
          <div class="flex flex-col gap-1">
            <p class="text-sm font-bold text-[var(--color-text-primary)]">
              <a [routerLink]="['/sessions', s.id]" class="underline">{{ topic(s) }}</a>
              <span class="font-normal text-[var(--color-text-muted)]">
                · {{ s.groupName }} · {{ clock.time(s.startsAt) }}–{{ clock.time(s.endsAt) }}
                @if (s.location) {
                  · {{ s.location }}
                }
              </span>
            </p>
            <app-check-in-panel [session]="s" [presetCode]="open().length === 1 ? code() : null" />
          </div>
        }
      }
    </div>
  `,
})
export class CheckInComponent implements OnInit {
  private readonly lms = inject(LmsService);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  protected readonly clock = inject(ClockFormatService);

  readonly code = signal<string | null>(null);
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  private readonly today = signal<ScheduleSession[]>([]);

  /** Classes that can be started now, or were started and not yet ended. */
  readonly open = computed(() => {
    const now = new Date();
    return this.today().filter((s) => {
      if (isCancelledStatus(s.status)) return false;
      const window = startWindow(s.startsAt, s.endsAt, now);
      // An hour after the end, as on the server, a class can still be ended.
      const endable = now.getTime() <= new Date(s.endsAt).getTime() + 60 * 60_000;
      return window === 'open' || (window === 'closed' && endable);
    });
  });

  readonly next = computed(() => {
    const now = Date.now();
    return this.today()
      .filter((s) => !isCancelledStatus(s.status) && new Date(s.startsAt).getTime() > now)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  });

  protected readonly topic = (s: ScheduleSession) => getSessionDisplayTopic(s);

  ngOnInit(): void {
    this.code.set(codeFromFragment(this.route.snapshot.fragment));
    // The code is good for a minute or two; keep it out of the address bar and history.
    if (this.code()) this.location.replaceState('/check-in');
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const to = new Date(from);
    to.setDate(to.getDate() + 1);
    this.lms.getSchedule(from, to).subscribe({
      next: (sessions) => {
        this.today.set(sessions);
        this.loading.set(false);
      },
      error: () => {
        this.loadFailed.set(true);
        this.loading.set(false);
      },
    });
  }
}
