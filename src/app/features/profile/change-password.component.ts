import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { whyPasswordRefused } from '../auth/activate/password-rules';

/**
 * Changing your own password. The server checks the current one, applies the
 * same rules as setting one from an invite, and signs this device in afresh.
 */
@Component({
  selector: 'app-change-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [FormsModule],
  template: `
    <section
      class="p-6 md:p-8 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]"
      aria-labelledby="change-password-title"
    >
      <h3
        id="change-password-title"
        class="text-lg font-bold text-[var(--color-text-primary)] mb-1 flex items-center gap-2"
      >
        <i class="pi pi-lock text-[var(--color-secondary)]" aria-hidden="true"></i>
        Change password
      </h3>
      <p class="text-sm text-[var(--color-text-muted)] mb-6">
        Forgotten it? Ask the school, which can send a new link.
      </p>

      <form class="grid grid-cols-1 md:grid-cols-3 gap-4" (ngSubmit)="submit()" novalidate>
        <input
          type="text"
          name="username"
          autocomplete="username"
          [value]="username()"
          class="hidden"
          readonly
          tabindex="-1"
          aria-hidden="true"
        />
        <div>
          <label for="current-password" class="form-label">Current password</label>
          <input
            id="current-password"
            name="current"
            type="password"
            autocomplete="current-password"
            class="field"
            [ngModel]="current()"
            (ngModelChange)="current.set($event)"
            [attr.aria-invalid]="submitted() && !current()"
          />
        </div>
        <div>
          <label for="next-password" class="form-label">New password</label>
          <input
            id="next-password"
            name="next"
            type="password"
            autocomplete="new-password"
            class="field"
            [ngModel]="next()"
            (ngModelChange)="next.set($event)"
            [attr.aria-invalid]="submitted() && !!nextProblem()"
            aria-describedby="next-password-hint"
          />
          <span
            id="next-password-hint"
            class="mt-1.5 block text-xs"
            [class.text-[var(--color-error-foreground)]]="submitted() && nextProblem()"
            [class.text-[var(--color-text-muted)]]="!(submitted() && nextProblem())"
            >{{ (submitted() && nextProblem()) || 'At least 8 characters.' }}</span
          >
        </div>
        <div>
          <label for="confirm-next-password" class="form-label">Type it again</label>
          <input
            id="confirm-next-password"
            name="confirm"
            type="password"
            autocomplete="new-password"
            class="field"
            [ngModel]="confirm()"
            (ngModelChange)="confirm.set($event)"
            [attr.aria-invalid]="submitted() && !!confirmProblem()"
            [attr.aria-describedby]="submitted() && confirmProblem() ? 'confirm-next-error' : null"
          />
          @if (submitted() && confirmProblem()) {
            <span
              id="confirm-next-error"
              class="mt-1.5 block text-xs text-[var(--color-error-foreground)]"
              >{{ confirmProblem() }}</span
            >
          }
        </div>

        <div class="md:col-span-3 flex flex-wrap items-center gap-3">
          <button type="submit" class="save-btn" [disabled]="saving()">
            {{ saving() ? 'Saving…' : 'Change password' }}
          </button>
          @if (problem()) {
            <span role="alert" class="text-sm text-[var(--color-error-foreground)]">{{
              problem()
            }}</span>
          }
        </div>
      </form>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .form-label {
      display: block;
      margin-bottom: 6px;
      font-size: 12px;
      font-weight: 700;
      color: var(--color-text-secondary);
    }
    .field {
      box-sizing: border-box;
      width: 100%;
      border: 1px solid var(--color-border);
      border-radius: 10px;
      background: var(--color-surface);
      color: var(--color-text-primary);
      padding: 10px 12px;
      font-size: 14px;
    }
    .field:focus {
      outline: none;
      border-color: var(--color-secondary);
    }
    .save-btn {
      border: none;
      border-radius: 10px;
      background: var(--color-primary);
      color: var(--color-primary-content);
      padding: 10px 18px;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
    .save-btn:disabled {
      opacity: 0.7;
      cursor: not-allowed;
    }
  `,
})
export class ChangePasswordComponent {
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotificationService);

  readonly current = signal('');
  readonly next = signal('');
  readonly confirm = signal('');
  readonly submitted = signal(false);
  readonly saving = signal(false);
  readonly problem = signal<string | null>(null);

  readonly username = computed(() => {
    const user = this.auth.currentUser();
    return user?.studentCode || user?.email || '';
  });

  readonly nextProblem = computed(() =>
    whyPasswordRefused(this.next(), this.auth.currentUser()?.studentCode)
  );
  readonly confirmProblem = computed(() =>
    this.confirm() === this.next() ? null : 'The two passwords are not the same.'
  );

  submit(): void {
    this.submitted.set(true);
    if (!this.current() || this.nextProblem() || this.confirmProblem() || this.saving()) return;

    this.saving.set(true);
    this.problem.set(null);
    this.auth
      .changePassword({
        currentPassword: this.current(),
        newPassword: this.next(),
        confirmNewPassword: this.confirm(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.submitted.set(false);
          this.current.set('');
          this.next.set('');
          this.confirm.set('');
          this.notify.showSuccess('Password changed.');
        },
        error: (err) => {
          this.saving.set(false);
          this.problem.set(
            err?.status === 0
              ? 'Could not reach the server. Check your connection and try again.'
              : err?.error?.message || 'The password could not be changed.'
          );
        },
      });
  }
}
