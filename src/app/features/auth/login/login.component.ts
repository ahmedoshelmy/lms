import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { safeReturnUrl } from '../../../core/utils/return-url.utils';
import { studentCodeOrEmail } from '../../../core/utils/student-code.utils';

/** What to say when a sign-in fails and the server gave no words of its own. */
export function loginFailureMessage(status: number | undefined): string {
  if (status === 429) return 'Too many attempts. Wait a minute, then try again.';
  if (status === 0) return 'Could not reach the server. Check your connection and try again.';
  if (status !== undefined && status >= 500) return 'Something went wrong. Try again in a moment.';
  return 'Invalid student code, email or password.';
}

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
})
export class LoginComponent {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);
  private notify = inject(NotificationService);
  private route = inject(ActivatedRoute);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);

  loading = signal(false);
  error = signal<string | null>(null);

  form = this.fb.nonNullable.group({
    // A family signs in with their child's code (MV-48213), staff with an
    // email. The server tells the two apart.
    email: ['', [Validators.required, studentCodeOrEmail]],
    password: ['', [Validators.required]],
  });

  get emailControl() {
    return this.form.controls.email;
  }

  get passwordControl() {
    return this.form.controls.password;
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      // To the first field that needs fixing, whose error is read with it.
      afterNextRender(
        () => this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        { injector: this.injector }
      );
      return;
    }

    this.loading.set(true);
    this.error.set(null);

    const { email, password } = this.form.getRawValue();
    this.auth.login({ email: email.trim(), password }).subscribe({
      next: (user) => {
        this.loading.set(false);
        this.notify.showSuccess(`Welcome back, ${user.name}`);
        // Only a path within the app: the link that brought them here could
        // have been written by anybody.
        this.router.navigateByUrl(safeReturnUrl(this.route.snapshot.queryParams['returnUrl']));
      },
      error: (err) => {
        this.loading.set(false);
        // The server's own words first: a lockout says how long. A refusal
        // without words is only "wrong password" when it is a 401 or 400; a
        // rate limit or a server that cannot be reached is not the person's
        // mistake, and telling them it was sends them to retype it.
        this.error.set(err?.error?.message || loginFailureMessage(err?.status));
      },
    });
  }
}
