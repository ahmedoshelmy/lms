import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { InviteCheck } from '../../../core/interfaces/Login';
import { whyPasswordRefused } from './password-rules';

/** What the page says when a link cannot be used and the server gave no words. */
export const LINK_UNUSABLE =
  'This link has expired or has already been used. Ask the school to send a new one.';

/**
 * Where a family lands from the invite link the school sent on WhatsApp.
 *
 * The token comes after `#`, so it never reaches a server log or the school's
 * own web server; it is taken off the address as soon as it has been read.
 * Setting the password signs the family in.
 */
@Component({
  selector: 'app-activate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './activate.component.html',
})
export class ActivateComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly platformId = inject(PLATFORM_ID);

  private token = '';

  readonly state = signal<'checking' | 'ready' | 'unusable'>('checking');
  readonly invite = signal<InviteCheck | null>(null);
  readonly problem = signal<string | null>(null);
  readonly saving = signal(false);
  readonly submitted = signal(false);

  readonly password = signal('');
  readonly confirm = signal('');

  readonly passwordProblem = computed(() =>
    whyPasswordRefused(this.password(), this.invite()?.studentCode)
  );
  readonly confirmProblem = computed(() =>
    this.confirm() === this.password() ? null : 'The two passwords are not the same.'
  );

  ngOnInit(): void {
    this.token = (this.route.snapshot.fragment ?? '').trim();

    // Off the address bar and out of the history: anybody who borrows the
    // phone afterwards should not find a working link in it.
    if (isPlatformBrowser(this.platformId)) {
      this.location.replaceState('/activate');
    }

    if (!this.token) {
      this.state.set('unusable');
      this.problem.set(LINK_UNUSABLE);
      return;
    }

    this.auth.checkInvite(this.token).subscribe({
      next: (invite) => {
        this.invite.set(invite);
        this.state.set('ready');
      },
      error: (err) => {
        this.state.set('unusable');
        this.problem.set(
          err?.status === 0
            ? 'Could not reach the school. Check your connection and open the link again.'
            : err?.error?.message || LINK_UNUSABLE
        );
      },
    });
  }

  submit(): void {
    this.submitted.set(true);
    if (this.passwordProblem() || this.confirmProblem() || this.saving()) return;

    this.saving.set(true);
    this.problem.set(null);
    this.auth.activate(this.token, this.password()).subscribe({
      next: () => {
        this.saving.set(false);
        this.router.navigateByUrl('/dashboard');
      },
      error: (err) => {
        this.saving.set(false);
        this.problem.set(err?.error?.message || 'The password could not be set. Try again.');
      },
    });
  }
}
