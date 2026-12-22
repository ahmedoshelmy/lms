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
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { CheckInCode } from '../../core/interfaces/CheckIn';
import { LmsService } from '../../core/services/lms.service';
import { checkInLink } from '../../core/utils/check-in.utils';
import { QrCodeComponent } from '../../shared/components/qr-code/qr-code.component';

/**
 * The admin's screen at the front desk: a QR code an instructor scans when
 * their phone's location will not do, and the same six digits to type. Both
 * change every minute; the one before still works, so a scan at the turn is
 * not wasted.
 */
@Component({
  selector: 'app-check-in-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [QrCodeComponent],
  template: `
    <div
      class="mx-auto max-w-sm flex flex-col items-center gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6"
    >
      @if (code(); as c) {
        <div class="w-full max-w-[18rem]">
          <app-qr-code [value]="link()" label="Check-in code for instructors to scan" />
        </div>
        <p
          class="text-4xl font-extrabold tracking-[0.3em] text-[var(--color-text-primary)]"
          aria-live="polite"
        >
          {{ c.code }}
        </p>
        <p class="text-xs text-[var(--color-text-muted)]">Changes in {{ secondsLeft() }} s</p>
      } @else if (failed()) {
        <p class="text-sm text-[var(--color-text-muted)]">The code could not be loaded.</p>
        <button
          type="button"
          class="text-sm font-bold text-[var(--color-secondary)] underline"
          (click)="fetch()"
        >
          Try again
        </button>
      } @else {
        <p class="text-sm text-[var(--color-text-muted)]">Loading the code…</p>
      }
      <p class="text-xs text-center text-[var(--color-text-muted)]">
        For an instructor whose location does not work: they scan this with the phone’s camera, or
        type the digits under Start.
      </p>
    </div>
  `,
})
export class CheckInCodeComponent implements OnInit {
  private readonly lms = inject(LmsService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  readonly code = signal<CheckInCode | null>(null);
  readonly failed = signal(false);
  private readonly now = signal(Date.now());
  private fetching = false;
  /** With this machine's clock behind the server's, never ask more than every few seconds. */
  private lastFetch = 0;

  readonly link = computed(() =>
    checkInLink(this.document.location?.origin ?? '', this.code()?.code ?? '')
  );
  readonly secondsLeft = computed(() => {
    const c = this.code();
    if (!c) return 0;
    return Math.max(0, Math.ceil((new Date(c.refreshesAt).getTime() - this.now()) / 1000));
  });

  ngOnInit(): void {
    this.fetch();
    if (!isPlatformBrowser(this.platformId)) return;
    const timer = setInterval(() => {
      this.now.set(Date.now());
      if (this.code() && this.secondsLeft() === 0 && Date.now() - this.lastFetch > 5000) {
        this.fetch();
      }
    }, 1000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  fetch(): void {
    if (this.fetching) return;
    this.fetching = true;
    this.lastFetch = Date.now();
    this.failed.set(false);
    this.lms.getCheckInCode().subscribe({
      next: (c) => {
        this.fetching = false;
        this.now.set(Date.now());
        this.code.set(c);
      },
      error: () => {
        this.fetching = false;
        this.failed.set(true);
        this.code.set(null);
      },
    });
  }
}
