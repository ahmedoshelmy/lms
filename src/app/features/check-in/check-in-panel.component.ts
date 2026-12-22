import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { CheckInReading, SessionCheckIn } from '../../core/interfaces/CheckIn';
import { Role } from '../../core/interfaces/Role';
import { AuthService } from '../../core/services/auth.service';
import { ClockFormatService } from '../../core/services/clock-format.service';
import { LmsService } from '../../core/services/lms.service';
import { LocationService } from '../../core/services/location.service';
import {
  START_OPENS_BEFORE_MINUTES,
  bandLabel,
  canBeExcused,
  methodLabel,
  startWindow,
  typedCode,
} from '../../core/utils/check-in.utils';
import { isCancelledStatus } from '../../core/utils/session-slots.utils';

/** The class this panel starts and ends: the fields of a schedule session it reads. */
export interface CheckInClass {
  id: number;
  startsAt: string;
  endsAt: string;
  status: string;
  instructorId: number;
}

type Busy = 'locating' | 'sending' | null;

/**
 * Start and End for the class's own instructor, and what was recorded for
 * operations. The phone's position is read once per press and sent with it;
 * when it will not do, the admin's six-digit code confirms instead.
 */
@Component({
  selector: 'app-check-in-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [FormsModule],
  template: `
    @if (shown()) {
      <section class="check-in" aria-labelledby="check-in-title">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 id="check-in-title" class="check-in__title">
              <i class="pi pi-stopwatch" aria-hidden="true"></i> Start and end
            </h2>
            <p class="check-in__status" aria-live="polite">
              @if (checkIn(); as c) {
                @if (c.startedAt) {
                  Started {{ clock.time(c.startedAt) }}
                  <span class="check-in__chip" [class]="'check-in__chip--' + c.band">
                    {{ bandText() }}
                  </span>
                  <span class="check-in__how" [class.check-in__how--warn]="!c.startConfirmed">
                    {{ startHow() }}
                  </span>
                  @if (c.endedAt) {
                    · Ended {{ clock.time(c.endedAt) }}
                  }
                } @else {
                  Not started yet
                }
              } @else if (loadFailed()) {
                Could not load the start time.
                <button type="button" class="check-in__link" (click)="load()">Try again</button>
              } @else {
                Loading…
              }
            </p>
          </div>

          @if (mine() && checkIn(); as c) {
            <div class="flex flex-wrap gap-2">
              @if (!c.startedAt && window() !== 'closed') {
                <button
                  type="button"
                  class="check-in__btn check-in__btn--primary"
                  [disabled]="busy() !== null || window() !== 'open'"
                  (click)="start()"
                >
                  <i class="pi pi-play" aria-hidden="true"></i>
                  {{ busy() === 'locating' ? 'Finding your location…' : 'Start class' }}
                </button>
              } @else if (!c.endedAt) {
                <button
                  type="button"
                  class="check-in__btn"
                  [disabled]="busy() !== null"
                  (click)="end()"
                >
                  <i class="pi pi-stop" aria-hidden="true"></i>
                  {{ busy() === 'locating' ? 'Finding your location…' : 'End class' }}
                </button>
              }
            </div>
          }
        </div>

        @if (mine() && checkIn(); as c) {
          @if (!c.startedAt && window() === 'early') {
            <p class="check-in__hint">Start opens {{ opensBefore }} minutes before the class.</p>
          } @else if (!c.startedAt && window() === 'closed') {
            <p class="check-in__hint">
              This class was not started here. Tell operations if you taught it.
            </p>
          }
          @if (problem(); as p) {
            <p class="check-in__note" role="status">{{ p }}</p>
          }
          @if (offerCode()) {
            <form class="check-in__code" (ngSubmit)="startWithCode()">
              <label for="check-in-code">The six digits on the admin’s screen</label>
              <div class="flex gap-2">
                <input
                  id="check-in-code"
                  name="code"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  maxlength="6"
                  class="check-in__input"
                  [ngModel]="code()"
                  (ngModelChange)="code.set($event)"
                />
                <button
                  type="submit"
                  class="check-in__btn check-in__btn--primary"
                  [disabled]="busy() !== null || !codeReady()"
                >
                  {{ c.startedAt ? 'Confirm' : 'Start with code' }}
                </button>
              </div>
            </form>
          } @else if (!c.startConfirmed && !c.endedAt && window() === 'open') {
            <button type="button" class="check-in__link" (click)="showCode.set(true)">
              Location not working? Use the admin’s code
            </button>
          }
        }

        @if (isAdmin() && checkIn(); as c) {
          @if (c.excuseReason) {
            <p class="check-in__hint">
              Excused{{ c.excusedByName ? ' by ' + c.excusedByName : '' }}: {{ c.excuseReason }}
              <button
                type="button"
                class="check-in__link"
                [disabled]="busy() !== null"
                (click)="removeExcuse()"
              >
                Remove excuse
              </button>
            </p>
          } @else if (excusable()) {
            @if (excusing()) {
              <form class="check-in__code" (ngSubmit)="excuse()">
                <label for="check-in-excuse">Why this late start does not count</label>
                <div class="flex flex-wrap gap-2">
                  <input
                    id="check-in-excuse"
                    name="reason"
                    maxlength="300"
                    class="check-in__input check-in__input--wide"
                    [ngModel]="reason()"
                    (ngModelChange)="reason.set($event)"
                  />
                  <button
                    type="submit"
                    class="check-in__btn check-in__btn--primary"
                    [disabled]="busy() !== null || reason().trim().length < 3"
                  >
                    Excuse
                  </button>
                  <button type="button" class="check-in__btn" (click)="excusing.set(false)">
                    Cancel
                  </button>
                </div>
              </form>
            } @else {
              <button type="button" class="check-in__link" (click)="excusing.set(true)">
                Excuse this late start
              </button>
            }
          }
        }
      </section>
    }
  `,
  styles: `
    .check-in {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: 16px;
      padding: 1rem 1.25rem;
      margin-bottom: 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
    }
    .check-in__title {
      font-size: 0.95rem;
      font-weight: 800;
      color: var(--color-text-primary);
      display: flex;
      align-items: center;
      gap: 0.4rem;
    }
    .check-in__status {
      margin-top: 0.25rem;
      font-size: 0.85rem;
      color: var(--color-text-secondary);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
    }
    .check-in__chip {
      font-size: 0.72rem;
      font-weight: 700;
      padding: 0.1rem 0.5rem;
      border-radius: 999px;
      background: var(--color-success-background);
      color: var(--color-success-foreground);
    }
    .check-in__chip--Late,
    .check-in__chip--VeryLate {
      background: var(--color-warning-background);
      color: var(--color-warning-foreground);
    }
    .check-in__how {
      font-size: 0.78rem;
      color: var(--color-text-muted);
    }
    .check-in__how--warn {
      color: var(--color-warning-foreground);
      font-weight: 600;
    }
    .check-in__btn {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      min-height: 44px;
      padding: 0.5rem 1rem;
      border-radius: 12px;
      font-size: 0.85rem;
      font-weight: 700;
      border: 1px solid var(--color-border);
      background: var(--color-surface);
      color: var(--color-text-primary);
      cursor: pointer;
    }
    .check-in__btn--primary {
      background: var(--color-primary);
      border-color: var(--color-primary);
      color: var(--color-primary-content);
    }
    .check-in__btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .check-in__hint,
    .check-in__note {
      font-size: 0.8rem;
      color: var(--color-text-muted);
    }
    .check-in__note {
      color: var(--color-warning-foreground);
      background: var(--color-warning-background);
      border-radius: 10px;
      padding: 0.5rem 0.75rem;
    }
    .check-in__link {
      align-self: flex-start;
      background: none;
      border: none;
      padding: 0;
      font-size: 0.8rem;
      font-weight: 700;
      color: var(--color-secondary);
      text-decoration: underline;
      cursor: pointer;
    }
    .check-in__code {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      font-size: 0.8rem;
      color: var(--color-text-secondary);
    }
    .check-in__input {
      width: 9rem;
      min-height: 44px;
      padding: 0.4rem 0.75rem;
      border-radius: 10px;
      border: 1px solid var(--color-border);
      background: var(--color-surface);
      color: var(--color-text-primary);
      font-size: 1.1rem;
      letter-spacing: 0.2em;
    }
    .check-in__input--wide {
      width: min(22rem, 100%);
      letter-spacing: normal;
      font-size: 0.9rem;
    }
  `,
})
export class CheckInPanelComponent implements OnInit {
  readonly session = input.required<CheckInClass>();
  /** A code arriving from the admin's QR, used at once. */
  readonly presetCode = input<string | null>(null);

  private readonly lms = inject(LmsService);
  private readonly auth = inject(AuthService);
  private readonly location = inject(LocationService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly clock = inject(ClockFormatService);

  protected readonly opensBefore = START_OPENS_BEFORE_MINUTES;
  readonly checkIn = signal<SessionCheckIn | null>(null);
  readonly loadFailed = signal(false);
  readonly busy = signal<Busy>(null);
  readonly problem = signal<string | null>(null);
  readonly showCode = signal(false);
  readonly code = signal('');
  readonly excusing = signal(false);
  readonly reason = signal('');
  private readonly now = signal(new Date());

  readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));
  readonly mine = computed(
    () =>
      this.auth.hasRole(Role.Instructor) && this.session().instructorId === this.auth.getUserId()
  );
  readonly shown = computed(
    () => (this.mine() || this.isAdmin()) && !isCancelledStatus(this.session().status)
  );
  readonly window = computed(() =>
    startWindow(this.session().startsAt, this.session().endsAt, this.now())
  );
  readonly codeReady = computed(() => typedCode(this.code()) !== null);
  readonly offerCode = computed(() => {
    const c = this.checkIn();
    if (!c || c.endedAt || c.isOnline) return false;
    if (c.startedAt && c.startConfirmed) return false;
    return this.showCode() && this.window() === 'open';
  });
  readonly excusable = computed(() => canBeExcused(this.checkIn()));
  readonly bandText = computed(() => {
    const c = this.checkIn();
    return c ? bandLabel(c.band, c.minutesLate) : '';
  });
  readonly startHow = computed(() => {
    const c = this.checkIn();
    return c ? methodLabel(c.startMethod, c.startConfirmed) : '';
  });

  ngOnInit(): void {
    if (!this.shown()) return;
    this.load();
    if (isPlatformBrowser(this.platformId)) {
      const timer = setInterval(() => this.now.set(new Date()), 30_000);
      this.destroyRef.onDestroy(() => clearInterval(timer));
    }
  }

  load(): void {
    this.loadFailed.set(false);
    this.lms.getCheckIn(this.session().id).subscribe({
      next: (c) => {
        this.checkIn.set(c);
        const preset = this.presetCode();
        if (preset && this.mine()) {
          this.code.set(preset);
          this.showCode.set(true);
          if (!c.endedAt && !(c.startedAt && c.startConfirmed)) this.startWithCode();
        }
      },
      error: () => this.loadFailed.set(true),
    });
  }

  async start(): Promise<void> {
    const reading = await this.readLocation();
    this.send(this.lms.startClass(this.session().id, reading));
  }

  async end(): Promise<void> {
    const reading = await this.readLocation();
    this.send(this.lms.endClass(this.session().id, reading));
  }

  startWithCode(): void {
    const code = typedCode(this.code());
    if (!code) return;
    this.problem.set(null);
    this.send(this.lms.startClass(this.session().id, { code }));
  }

  excuse(): void {
    const reason = this.reason().trim();
    if (reason.length < 3) return;
    this.busy.set('sending');
    this.lms.excuseLateStart(this.session().id, reason).subscribe({
      next: (c) => {
        this.checkIn.set(c);
        this.excusing.set(false);
        this.reason.set('');
        this.busy.set(null);
      },
      error: () => this.busy.set(null),
    });
  }

  removeExcuse(): void {
    this.busy.set('sending');
    this.lms.removeLateExcuse(this.session().id).subscribe({
      next: (c) => {
        this.checkIn.set(c);
        this.busy.set(null);
      },
      error: () => this.busy.set(null),
    });
  }

  /** An online class needs no position: it may be started from anywhere. */
  private async readLocation(): Promise<CheckInReading> {
    this.problem.set(null);
    if (this.checkIn()?.isOnline) return {};
    this.busy.set('locating');
    const result = await this.location.read();
    if ('problem' in result) {
      this.problem.set(result.problem);
      return {};
    }
    return result.reading;
  }

  private send(request: Observable<SessionCheckIn>): void {
    this.busy.set('sending');
    request.subscribe({
      next: (c) => {
        this.checkIn.set(c);
        this.busy.set(null);
        this.now.set(new Date());
        if (c.note) {
          // The phone's own reason, when it gave one, says more than the server's.
          this.problem.set(this.problem() ?? c.note);
          this.showCode.set(true);
        } else if (c.startConfirmed) {
          this.problem.set(null);
          this.showCode.set(false);
          this.code.set('');
        }
      },
      error: () => this.busy.set(null),
    });
  }
}
