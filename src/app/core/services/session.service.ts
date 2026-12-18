import {
  DOCUMENT,
  DestroyRef,
  Injectable,
  PLATFORM_ID,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { AUTH_STORAGE_KEY, AuthService } from './auth.service';
import { LmsService } from './lms.service';
import { NotificationCenterService } from './notification-center.service';
import { OperationsService } from './operations.service';
import { ReferenceCache } from './reference-cache.service';
import { StudentRecordService } from './student-record.service';
import { ConfirmService } from './confirm.service';
import { PushService } from './push.service';
import { hasUnsavedWork } from '../guards/unsaved-changes.guard';

/**
 * Ending a session, in one place.
 *
 * Signing out used to be written out three times (sidebar, "access denied",
 * the outstanding-work window), and the fourth way a session ends -- the
 * server refusing to renew it -- left the bell and the outstanding-work list
 * filled in for the next person on the machine. Another tab signing out did
 * nothing here at all.
 *
 * Whatever ends a session, this clears up after it: it watches for the
 * signed-in user going away rather than relying on every way out to remember.
 * Started by the main layout, so it costs nothing on the login page.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly auth = inject(AuthService);
  private readonly lms = inject(LmsService);
  private readonly router = inject(Router);
  private readonly bell = inject(NotificationCenterService);
  private readonly referenceCache = inject(ReferenceCache);
  private readonly operations = inject(OperationsService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document = inject(DOCUMENT);
  private readonly confirm = inject(ConfirmService);
  private readonly push = inject(PushService);
  private readonly studentRecord = inject(StudentRecordService);

  /** The page in the signed-in shell, told by its outlet. */
  private openPage: unknown = null;

  constructor() {
    effect(() => {
      if (!this.auth.isLoggedIn()) {
        untracked(() => this.clearLeftovers());
      }
    });

    const view = this.document.defaultView;
    if (isPlatformBrowser(this.platformId) && view) {
      const listener = (event: StorageEvent) => this.onStorage(event);
      view.addEventListener('storage', listener);
      inject(DestroyRef).onDestroy(() => view.removeEventListener('storage', listener));
    }
  }

  pageOpened(page: unknown): void {
    this.openPage = page;
  }

  pageClosed(page: unknown): void {
    if (this.openPage === page) this.openPage = null;
  }

  /**
   * Sign out from the menu: first asks, if the page open has unsaved work.
   *
   * The leave-page guard cannot: it lets everything through once nobody is
   * signed in, so a register half marked was lost without a word.
   */
  async askToSignOut(): Promise<void> {
    if (hasUnsavedWork(this.openPage)) {
      const leave = await this.confirm.ask({
        header: 'Sign out without saving?',
        message: 'Changes on this page have not been saved. If you sign out now, they are lost.',
        acceptLabel: 'Sign out without saving',
        rejectLabel: 'Stay signed in',
        danger: true,
      });
      if (!leave) return;
    }
    await this.signOut();
  }

  /**
   * The person chose to sign out: take this device off their notifications,
   * tell the server, then end it here.
   *
   * The device goes first, because removing it from the server needs the
   * session that is about to end. Resolves once they are signed out.
   */
  async signOut(): Promise<void> {
    await this.push.forgetDevice().catch(() => undefined);
    await new Promise<void>((done) => {
      const finish = () => {
        this.endHere();
        done();
      };
      this.lms.logout().subscribe({ next: finish, error: finish });
    });
  }

  private endHere(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }

  /** What a session leaves behind in memory, emptied when it ends. */
  private clearLeftovers(): void {
    this.bell.clear();
    this.referenceCache.clear();
    this.operations.clear();
    this.studentRecord.clear();
  }

  /**
   * Another tab signed out, signed in as somebody else, or refreshed the
   * session of the same person.
   */
  private onStorage(event: StorageEvent): void {
    if (event.key !== AUTH_STORAGE_KEY && event.key !== null) return;

    const stored = this.document.defaultView?.localStorage.getItem(AUTH_STORAGE_KEY) ?? null;
    if (!stored) {
      if (this.auth.isLoggedIn()) this.endHere();
      return;
    }

    let storedId: number | null = null;
    try {
      storedId = (JSON.parse(stored) as { id?: number }).id ?? null;
    } catch {
      storedId = null;
    }

    // A different person now owns this browser's session. Start again as
    // them rather than show one person's page with another's permissions.
    if (this.auth.isLoggedIn() && storedId !== this.auth.getUserId()) {
      this.reload();
      return;
    }

    // The same person, with a token another tab has just refreshed: use it,
    // rather than refresh again with a cookie that has since been replaced.
    if (this.auth.isLoggedIn()) {
      this.auth.adoptStoredUser();
    }
  }

  /** Separate so tests can see it without reloading the test runner. */
  protected reload(): void {
    this.document.defaultView?.location.reload();
  }
}
