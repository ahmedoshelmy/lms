import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { LmsService } from './lms.service';
import { AuthService } from './auth.service';
import { Role } from '../interfaces/Role';
import { silentRequest } from '../interceptors/silent-statuses.token';
import { latestRequest } from '../utils/latest-request';
import {
  CancellationCauseName,
  OperationsRota,
  OutstandingWork,
  SessionClaim,
  WeekDay,
} from '../interfaces/Operations';

/**
 * The work the school has to get out of somebody before they carry on.
 *
 * Held here rather than in the window that shows it, because the answer has to
 * survive moving between pages: somebody sent off to mark a register comes back
 * to the same list one item shorter, and a component that reloaded from nothing
 * each time would flash an empty box on the way.
 */
@Injectable({ providedIn: 'root' })
export class OperationsService {
  private http = inject(HttpClient);
  private lms = inject(LmsService);
  private auth = inject(AuthService);
  private platformId = inject(PLATFORM_ID);

  /** What is outstanding, or null before anybody has asked. */
  readonly work = signal<OutstandingWork | null>(null);

  /**
   * The class they have been sent off to deal with.
   *
   * The window is in the way on purpose, but the way out of it leads to a page
   * it would otherwise cover. While this is set the window stands aside; it is
   * cleared the moment they navigate anywhere else, and the list is asked for
   * again, so finishing the job is what makes the item go away.
   */
  readonly workingOn = signal<number | null>(null);

  /**
   * Set when somebody closes the window while everything left in it is out
   * of their hands -- late registers only operations can now fill in. Lasts
   * until the page is reloaded or they sign out; new work they can do brings
   * the window straight back.
   */
  readonly snoozed = signal(false);

  private get base(): string {
    return `${this.lms.getApiUrl()}/operations`;
  }

  /**
   * How often a change of page may ask again. Every click used to: a morning of
   * moving round the timetable was a request per page for a list that changes
   * when a register is saved, not when somebody opens another page.
   */
  static readonly NavigationRefreshMs = 30_000;

  /** When the list was last asked for; 0 for never. */
  private lastAskedAt = 0;

  /** Only the newest question is answered, and signing out drops it. */
  private readonly outstanding = latestRequest();

  /**
   * Whether this person can have anything outstanding at all. Registers and
   * claims are for instructors and operations; the server answers nothing for
   * a student or for sales, so asking only costs a request on every page.
   */
  private applies(): boolean {
    return this.auth.hasAnyRole([Role.Admin, Role.Instructor]);
  }

  /**
   * Asks what is outstanding. Quiet about failure: a network blip must not put
   * an error toast in front of somebody every time they change page, and the
   * worst case is that the window does not appear until the next navigation.
   * Marked as a background request so the error interceptor agrees.
   */
  refresh(): void {
    if (!isPlatformBrowser(this.platformId) || !this.auth.isLoggedIn() || !this.applies()) {
      return;
    }

    this.lastAskedAt = Date.now();

    // An answer is only for whoever asked. One that lands after they signed
    // out -- or after somebody else signed in -- would put their work in front
    // of the next person.
    const askedBy = this.auth.getUserId();
    const stillTheirs = () => this.auth.isLoggedIn() && this.auth.getUserId() === askedBy;

    this.http
      .get<OutstandingWork>(`${this.base}/outstanding`, { context: silentRequest() })
      .pipe(this.outstanding.latest())
      .subscribe({
        next: (work) => stillTheirs() && this.work.set(work),
        error: () => stillTheirs() && this.work.set(null),
      });
  }

  /**
   * They have landed on another page. Asked again if they were off dealing
   * with one of these -- that is what takes the item off the list -- and
   * otherwise at most once every {@link NavigationRefreshMs}.
   */
  navigated(now = Date.now()): void {
    const wasWorking = this.workingOn() !== null;
    if (wasWorking) {
      this.workingOn.set(null);
    }

    if (wasWorking || now - this.lastAskedAt >= OperationsService.NavigationRefreshMs) {
      this.refresh();
    }
  }

  /** A register was just saved, so whatever it settled comes off the list now. */
  registerSaved(): void {
    this.refresh();
  }

  /** Stand aside while they go and do one of them. */
  startWorkingOn(sessionId: number): void {
    this.workingOn.set(sessionId);
  }

  clear(): void {
    this.outstanding.cancel();
    this.lastAskedAt = 0;
    this.work.set(null);
    this.workingOn.set(null);
    this.snoozed.set(false);
  }

  snooze(): void {
    this.snoozed.set(true);
  }

  /** An instructor saying a class did not happen. */
  raiseClaim(sessionId: number, reason: string): Observable<SessionClaim> {
    return this.http
      .post<SessionClaim>(`${this.base}/claims`, { sessionId, reason })
      .pipe(tap(() => this.refresh()));
  }

  /** Operations cancelling the class an instructor reported. */
  acceptClaim(
    id: number,
    cause: CancellationCauseName,
    shiftUpcomingSchedule = false
  ): Observable<SessionClaim> {
    return this.http
      .post<SessionClaim>(`${this.base}/claims/${id}/resolve`, {
        accept: true,
        cause,
        shiftUpcomingSchedule,
      })
      .pipe(tap(() => this.refresh()));
  }

  /** Operations sending it back, which puts the register back on the instructor. */
  rejectClaim(id: number, note: string): Observable<SessionClaim> {
    return this.http
      .post<SessionClaim>(`${this.base}/claims/${id}/resolve`, { accept: false, note })
      .pipe(tap(() => this.refresh()));
  }

  getRota(): Observable<OperationsRota> {
    return this.http.get<OperationsRota>(`${this.base}/rota`);
  }

  saveRota(admins: { userId: number; days: WeekDay[] }[]): Observable<OperationsRota> {
    return this.http
      .put<OperationsRota>(`${this.base}/rota`, { admins })
      .pipe(tap(() => this.refresh()));
  }
}
