import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { AuthService } from '../../../core/services/auth.service';
import { PushService } from '../../../core/services/push.service';
import { PwaService } from '../../../core/services/pwa.service';
import { Role } from '../../../core/interfaces/Role';

/** How long a dismissal lasts. Long enough not to nag, short enough to come back. */
const QUIET_DAYS = 3;
const DISMISSED_KEY = 'lms_notify_prompt_dismissed';

/** What the person in front of us needs to do next, if anything. */
type Ask = 'none' | 'install-apple' | 'install' | 'turn-on' | 'blocked';

/**
 * The bar that asks somebody to turn notifications on.
 *
 * It exists because of what this school already learned the hard way. The
 * register reminders went out by email for weeks and a hundred and twelve
 * classes stood unmarked; what finally worked was a window nobody could
 * dismiss. A notification setting buried in Profile is the same passive
 * channel as that email: the instructors who most need it are the least
 * likely to go looking for it.
 *
 * So the app asks, rather than waiting to be found. Dismissible, because a bar
 * that cannot be closed over a setting is a wall; but it comes back in three
 * days, because one dismissal is usually "not now" rather than "never".
 *
 * Not shown to students: they receive nothing from this system at all while
 * their accounts carry made-up addresses, so asking them to turn on
 * notifications would be asking for nothing.
 */
@Component({
  selector: 'app-notify-prompt',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  template: `
    @if (ask() !== 'none') {
      <aside class="np" role="region" aria-label="Notifications">
        <i class="np__icon pi pi-bell" aria-hidden="true"></i>

        <div class="np__body">
          @switch (ask()) {
            @case ('install-apple') {
              <p class="np__title">Get register reminders on this iPhone</p>
              <p class="np__text">
                Tap <strong>Share</strong> at the bottom of Safari, then
                <strong>Add to Home Screen</strong>. Open the app from the new icon and you'll be
                able to turn notifications on. Apple only allows them that way.
              </p>
            }
            @case ('install') {
              <p class="np__title">Install the app, then turn on reminders</p>
              <p class="np__text">
                You'll know within the hour when a class you taught still has no register — instead
                of hearing it from operations.
              </p>
            }
            @case ('turn-on') {
              <p class="np__title">Get told when a register is missing</p>
              <p class="np__text">
                A notification on this device about 45 minutes after a class, if nothing has been
                marked. One per class, nothing after 10:30pm.
              </p>
            }
            @case ('blocked') {
              <p class="np__title">Notifications are blocked for this site</p>
              <p class="np__text">
                Only your browser can undo that. Open its settings for this site, allow
                notifications, then reload.
              </p>
            }
          }

          @if (problem()) {
            <p class="np__problem">{{ problem() }}</p>
          }
        </div>

        <div class="np__actions">
          @if (ask() === 'install') {
            <button type="button" class="np__go" [disabled]="busy()" (click)="install()">
              Install
            </button>
          }
          @if (ask() === 'turn-on') {
            <button type="button" class="np__go" [disabled]="busy()" (click)="turnOn()">
              {{ busy() ? 'Just a moment…' : 'Turn on' }}
            </button>
          }
          <button type="button" class="np__later" (click)="dismiss()">
            {{ ask() === 'blocked' ? 'Close' : 'Not now' }}
          </button>
        </div>
      </aside>
    }
  `,
  styles: `
    .np {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-left: 4px solid var(--color-secondary);
      border-radius: 14px;
      padding: 16px 18px;
      margin-bottom: 20px;
    }

    .np__icon {
      color: var(--color-secondary);
      font-size: 1.15rem;
      margin-top: 2px;
      flex: 0 0 auto;
    }

    .np__body {
      flex: 1 1 auto;
      min-width: 0;
    }

    .np__title {
      margin: 0 0 4px;
      font-weight: 600;
      font-size: 0.95rem;
      color: var(--color-text-primary);
    }

    .np__text {
      margin: 0;
      font-size: 0.875rem;
      line-height: 1.5;
      color: var(--color-text-muted);
    }

    .np__problem {
      margin: 8px 0 0;
      font-size: 0.85rem;
      line-height: 1.45;
      color: var(--color-warning);
    }

    .np__actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 0 0 auto;
    }

    .np__go {
      border: 1px solid transparent;
      border-radius: 10px;
      padding: 0.5rem 1rem;
      font-weight: 600;
      font-size: 0.875rem;
      background: var(--color-primary);
      color: var(--color-surface);
      cursor: pointer;
    }

    .np__go:hover:not(:disabled) {
      background: var(--color-primary-hover);
    }

    .np__go:disabled {
      opacity: 0.6;
      cursor: default;
    }

    .np__later {
      border: none;
      background: none;
      color: var(--color-text-muted);
      font-size: 0.875rem;
      padding: 0.5rem 0.5rem;
      cursor: pointer;
    }

    .np__later:hover {
      color: var(--color-text-primary);
    }

    /* On a phone the buttons belong under the words, not squeezed beside them. */
    @media (max-width: 640px) {
      .np {
        flex-wrap: wrap;
      }
      .np__actions {
        width: 100%;
        justify-content: flex-end;
      }
    }
  `,
})
export class NotifyPromptComponent implements OnInit {
  private readonly push = inject(PushService);
  private readonly pwa = inject(PwaService);
  private readonly auth = inject(AuthService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly busy = this.push.working;
  protected readonly problem = signal<string | null>(null);

  /** Set once the bar has been closed, so it goes away without a reload. */
  private readonly hidden = signal(false);

  protected readonly ask = computed<Ask>(() => {
    if (!this.isBrowser || this.hidden() || this.quiet()) {
      return 'none';
    }

    // Students are not on this system's mailing list at all, so there is
    // nothing to turn on for them.
    const role = this.auth.currentUser()?.role;
    if (!role || role === Role.Student) {
      return 'none';
    }

    switch (this.push.state()) {
      case 'on':
      case 'unconfigured':
        return 'none';

      case 'blocked':
        return 'blocked';

      case 'unsupported':
        // On an iPhone this is not a dead end, it is the install step: Safari
        // has no notifications, the installed app does. Anywhere else it
        // really is a browser that cannot do this, and saying so would only
        // be noise.
        return this.pwa.isApple() && !this.pwa.installed() ? 'install-apple' : 'none';

      case 'off':
        return this.pwa.canInstall() && !this.pwa.installed() ? 'install' : 'turn-on';
    }
  });

  ngOnInit(): void {
    void this.push.refresh();
  }

  protected async turnOn(): Promise<void> {
    this.problem.set(null);
    const state = await this.push.enable();

    if (state === 'on') {
      this.hidden.set(true);
      return;
    }

    // 'blocked' and 'install-apple' re-render with their own wording; 'off'
    // after an attempt is the one that needs explaining.
    if (state === 'off') {
      this.problem.set(
        this.pwa.isApple()
          ? "That didn't work. Open the app from its Home Screen icon rather than Safari, then try again."
          : "That didn't work. Close the app completely, reopen it, and try once more."
      );
    }
  }

  protected async install(): Promise<void> {
    this.problem.set(null);
    await this.pwa.install();

    // The browser takes over from here. Whether they accepted or not, the next
    // thing to ask about is notifications, which the computed state handles on
    // its own once canInstall goes false.
  }

  protected dismiss(): void {
    this.hidden.set(true);

    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      // A browser that refuses storage just means it asks again next time,
      // which is a smaller problem than not rendering at all.
    }
  }

  /** Whether a recent dismissal is still standing. */
  private quiet(): boolean {
    try {
      const at = Number(localStorage.getItem(DISMISSED_KEY));
      if (!at) {
        return false;
      }

      return Date.now() - at < QUIET_DAYS * 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  }
}
