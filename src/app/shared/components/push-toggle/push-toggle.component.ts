import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { PushService, PushState } from '../../../core/services/push.service';

/**
 * Switching on notifications for this device.
 *
 * Per device rather than per account, which is the thing worth being plain
 * about: somebody who turns this on at their desk has not turned it on for
 * their phone, and the phone is where it matters. So the wording says "this
 * device" everywhere, and the control appears on the account page where
 * everybody can reach it rather than in Settings, which is kept out of the
 * production menu.
 *
 * Every state has something to say. A control that simply disappears when the
 * browser cannot do it leaves somebody looking for a feature they were told
 * about -- and on an iPhone the answer is a real instruction, because push
 * only works there once the app has been added to the Home Screen.
 */
@Component({
  selector: 'app-push-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  template: `
    <section
      class="p-6 md:p-8 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[0_2px_8px_rgba(0,0,0,0.02)]"
    >
      <h2 class="flex items-center gap-2 text-base font-semibold mb-1">
        <i class="pi pi-bell text-[var(--color-secondary)]" aria-hidden="true"></i>
        <span>Notifications on this device</span>
      </h2>

      <p class="text-sm text-[var(--color-text-muted)] mb-5">
        A register left unmarked after a class, a class cancelled or moved — on this device's
        lock screen, rather than only inside the app.
      </p>

      @switch (push.state()) {
        @case ('on') {
          <p class="push-state push-state--on">
            <i class="pi pi-check-circle" aria-hidden="true"></i>
            <span>This device will be notified.</span>
          </p>
          <button
            type="button"
            class="push-btn push-btn--quiet"
            [disabled]="push.working()"
            (click)="turnOff()"
          >
            Turn off on this device
          </button>
        }

        @case ('off') {
          <button
            type="button"
            class="push-btn"
            [disabled]="push.working()"
            (click)="turnOn()"
          >
            {{ push.working() ? 'Just a moment…' : 'Notify me on this device' }}
          </button>
          @if (failed()) {
            <p class="push-state push-state--warn mt-3">
              <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
              <span>
                That didn't work. On an iPhone, notifications only work once you've added this
                app to your Home Screen — open it from the Home Screen icon and try again.
              </span>
            </p>
          }
        }

        @case ('blocked') {
          <p class="push-state push-state--warn">
            <i class="pi pi-ban" aria-hidden="true"></i>
            <span>
              Notifications are blocked for this site, and only your browser can undo that:
              open its settings for this site and allow notifications, then reload.
            </span>
          </p>
        }

        @case ('unsupported') {
          <p class="push-state push-state--muted">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <span>
              This browser can't show notifications. On an iPhone, add the app to your Home
              Screen and open it from there; on a computer, use Chrome, Edge or Firefox.
            </span>
          </p>
        }

        @case ('unconfigured') {
          <p class="push-state push-state--muted">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <span>Notifications aren't switched on for this school yet.</span>
          </p>
        }
      }
    </section>
  `,
  styles: `
    .push-state {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-size: 0.875rem;
      line-height: 1.5;
      margin-bottom: 1rem;
    }
    .push-state i {
      margin-top: 0.15rem;
      flex-shrink: 0;
    }
    .push-state--on {
      color: var(--color-success);
    }
    .push-state--warn {
      color: var(--color-warning);
    }
    .push-state--muted {
      color: var(--color-text-muted);
      margin-bottom: 0;
    }

    .push-btn {
      border-radius: 10px;
      font-weight: 600;
      font-size: 0.875rem;
      padding: 0.625rem 1.125rem;
      background: var(--color-primary);
      color: var(--color-primary-content, #fff);
      border: 1px solid transparent;
      cursor: pointer;
      transition: background 0.15s ease;
    }
    .push-btn:hover:not(:disabled) {
      background: var(--color-primary-hover);
    }
    .push-btn:disabled {
      opacity: 0.6;
      cursor: default;
    }
    .push-btn--quiet {
      background: transparent;
      color: var(--color-text-muted);
      border-color: var(--color-border);
    }
    .push-btn--quiet:hover:not(:disabled) {
      background: var(--color-surface-hover);
      color: var(--color-text-primary);
    }
  `,
})
export class PushToggleComponent implements OnInit {
  protected readonly push = inject(PushService);

  /** Shown only after an attempt that did not take, so it is not a warning up front. */
  protected readonly failed = signal(false);

  ngOnInit(): void {
    void this.push.refresh();
  }

  protected async turnOn(): Promise<void> {
    this.failed.set(false);
    const state: PushState = await this.push.enable();

    // 'blocked' and 'unsupported' say their own piece; 'off' after an attempt
    // is the one that needs explaining, and on an iPhone it usually means the
    // app was opened in Safari rather than from the Home Screen.
    this.failed.set(state === 'off');
  }

  protected async turnOff(): Promise<void> {
    this.failed.set(false);
    await this.push.disable();
  }
}
