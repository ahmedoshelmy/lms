import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { LmsService } from '../../../core/services/lms.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { NotificationService } from '../../../core/services/notification.service';
import { StudentDetails } from '../../../core/interfaces/StudentDetails';
import { FamilyInvite } from '../../../core/interfaces/User';
import {
  inviteLink,
  inviteMessage,
  whatsAppLink,
  whatsAppNumber,
} from '../../../core/utils/family-invite.utils';

/** How each state reads on the page. */
const STATUS_TEXT = {
  NotInvited: 'Not invited yet',
  Invited: 'Invite sent',
  InviteExpired: 'Link expired',
  Active: 'Using the app',
} as const;

/**
 * Where a child's family is on the way into the app, and the one button that
 * moves them along: an invite link to send on WhatsApp.
 */
@Component({
  selector: 'app-family-access-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  template: `
    <section class="card" aria-labelledby="family-access-title">
      <div class="head">
        <div>
          <h2 id="family-access-title" class="title">
            <i class="pi pi-mobile" aria-hidden="true"></i> Family access
          </h2>
          <p class="muted">
            Student code
            <strong class="code">{{ student().studentCode || '—' }}</strong>
            ·
            <span class="status" [attr.data-status]="status()">{{ statusText() }}</span>
            @if (status() === 'Invited' && student().inviteExpiresAt) {
              <span>, link works until {{ day(student().inviteExpiresAt!) }}</span>
            }
            @if (status() === 'Active' && student().activatedAt) {
              <span> since {{ day(student().activatedAt!) }}</span>
            }
          </p>
        </div>
        <button type="button" class="btn primary" [disabled]="busy()" (click)="invite()">
          <i class="pi pi-send" aria-hidden="true"></i>
          {{
            busy()
              ? 'Making a link…'
              : status() === 'NotInvited'
                ? 'Invite family'
                : 'Send a new link'
          }}
        </button>
      </div>

      @if (made(); as made) {
        <div class="invite" role="status">
          <p class="muted">
            Send this to {{ made.studentName }}'s family. It works once, until
            {{ day(made.expiresAt) }}, and any older link has stopped working.
          </p>
          <label class="label" for="family-invite-link">Link</label>
          <input id="family-invite-link" class="link" readonly [value]="link()" />
          <div class="actions">
            <button type="button" class="btn" (click)="copy(link(), 'Link copied.')">
              <i class="pi pi-copy" aria-hidden="true"></i> Copy link
            </button>
            <button type="button" class="btn" (click)="copy(message(), 'Message copied.')">
              <i class="pi pi-clone" aria-hidden="true"></i> Copy message
            </button>
            <a class="btn whatsapp" [href]="whatsApp()" target="_blank" rel="noopener noreferrer">
              <i class="pi pi-whatsapp" aria-hidden="true"></i> Open in WhatsApp
            </a>
          </div>
          @if (!hasNumber()) {
            <p class="muted small">
              No phone number on record, so WhatsApp will ask who to send it to. Add the family's
              number with Edit Student.
            </p>
          }
        </div>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .card {
      padding: 20px 24px;
      border-radius: 24px;
      border: 1px solid var(--color-border);
      background: var(--color-surface);
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .title {
      margin: 0 0 4px;
      font-size: 15px;
      font-weight: 800;
      color: var(--color-text-primary);
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .title i {
      color: var(--color-secondary);
    }
    .muted {
      margin: 0;
      font-size: 13px;
      color: var(--color-text-muted);
    }
    .small {
      font-size: 12px;
      margin-top: 8px;
    }
    .code {
      color: var(--color-text-primary);
      letter-spacing: 0.04em;
      user-select: all;
    }
    .status {
      font-weight: 700;
      color: var(--color-text-secondary);
    }
    .status[data-status='Active'] {
      color: var(--color-success-foreground);
    }
    .status[data-status='InviteExpired'] {
      color: var(--color-warning-foreground);
    }
    .invite {
      margin-top: 16px;
      padding-top: 16px;
      border-top: 1px solid var(--color-border);
    }
    .label {
      display: block;
      margin: 12px 0 6px;
      font-size: 12px;
      font-weight: 700;
      color: var(--color-text-secondary);
    }
    .link {
      box-sizing: border-box;
      width: 100%;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--color-border);
      background: var(--color-background);
      color: var(--color-text-primary);
      font-size: 12px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 14px;
      border-radius: 12px;
      border: 1px solid var(--color-border);
      background: var(--color-surface);
      color: var(--color-text-primary);
      font-size: 12px;
      font-weight: 700;
      text-decoration: none;
      cursor: pointer;
    }
    .btn:disabled {
      opacity: 0.7;
      cursor: not-allowed;
    }
    .primary {
      border-color: transparent;
      background: var(--color-primary);
      color: var(--color-primary-content);
    }
    .whatsapp i {
      color: var(--color-success-foreground);
    }
  `,
})
export class FamilyAccessCardComponent {
  private readonly lms = inject(LmsService);
  private readonly confirm = inject(ConfirmService);
  private readonly notify = inject(NotificationService);
  private readonly platformId = inject(PLATFORM_ID);

  readonly student = input.required<StudentDetails>();

  /** A link was made; the page reloads the student to show the new state. */
  readonly invited = output<FamilyInvite>();

  readonly busy = signal(false);
  readonly made = signal<FamilyInvite | null>(null);

  readonly status = computed(() => this.student().familyAccess ?? 'NotInvited');
  readonly statusText = computed(() => STATUS_TEXT[this.status()]);

  private readonly origin = isPlatformBrowser(this.platformId) ? window.location.origin : '';

  readonly link = computed(() => {
    const made = this.made();
    return made ? inviteLink(this.origin, made.token) : '';
  });

  readonly message = computed(() => {
    const made = this.made();
    return made
      ? inviteMessage({
          studentName: made.studentName,
          studentCode: made.studentCode,
          link: this.link(),
          origin: this.origin,
        })
      : '';
  });

  readonly hasNumber = computed(() => !!whatsAppNumber(this.made()?.phone));
  readonly whatsApp = computed(() => whatsAppLink(this.made()?.phone, this.message()));

  async invite(): Promise<void> {
    if (this.busy()) return;

    // A family already using the app would be signed out of nothing, but the
    // link lets whoever opens it choose a new password: worth a second look.
    if (this.status() === 'Active') {
      const sure = await this.confirm.ask({
        header: 'Send a new link?',
        message:
          'This family already uses the app. Whoever opens the new link can choose a new password for the account. Do it when they have forgotten theirs.',
        acceptLabel: 'Make a new link',
      });
      if (!sure) return;
    }

    this.busy.set(true);
    this.lms.inviteFamily(this.student().id).subscribe({
      next: (invite) => {
        this.busy.set(false);
        this.made.set(invite);
        this.invited.emit(invite);
      },
      error: () => this.busy.set(false),
    });
  }

  async copy(text: string, done: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.notify.showSuccess(done);
    } catch {
      this.notify.showWarn('Could not copy. Select the link and copy it by hand.');
    }
  }

  day(iso: string): string {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}
