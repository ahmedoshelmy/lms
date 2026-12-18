import { Injectable, effect, inject, untracked } from '@angular/core';
import { Observable, catchError, shareReplay, throwError } from 'rxjs';
import { StudentSessionSummary } from '../interfaces/SessionSyllabus';
import { StudentDetails } from '../interfaces/StudentDetails';
import { AuthService } from './auth.service';
import { LmsService } from './lms.service';

/** How long a student's own record is reused before it is asked for again. */
const TTL_MS = 5 * 60_000;

interface Entry<T> {
  key: string;
  expires: number;
  value$: Observable<T>;
}

/**
 * The signed-in student's own record and class write-ups, shared by the
 * student home page and My learning.
 *
 * Both pages asked for the same two things on every visit, so moving between
 * them downloaded the student's whole record each time. Kept for five minutes,
 * for the person who asked only, and emptied when the session ends. A failed
 * answer is not kept, so a retry asks again.
 *
 * It empties itself rather than being emptied by SessionService, so that
 * nothing about it is in the first download: only the student pages load it.
 */
@Injectable({ providedIn: 'root' })
export class StudentRecordService {
  private readonly lms = inject(LmsService);
  private readonly auth = inject(AuthService);

  private recordEntry: Entry<StudentDetails> | null = null;
  private summariesEntry: Entry<StudentSessionSummary[]> | null = null;

  constructor() {
    effect(() => {
      if (!this.auth.isLoggedIn()) untracked(() => this.clear());
    });
  }

  /** `GET /students/me`. */
  record(): Observable<StudentDetails> {
    const key = String(this.auth.getUserId() ?? '');
    this.recordEntry = this.reuse(this.recordEntry, key, () => this.lms.getMyStudentRecord());
    return this.recordEntry.value$;
  }

  /** The write-ups of the classes a student has had. */
  summaries(studentId: number): Observable<StudentSessionSummary[]> {
    const key = `${this.auth.getUserId() ?? ''}:${studentId}`;
    this.summariesEntry = this.reuse(this.summariesEntry, key, () =>
      this.lms.getStudentSessionSummaries(studentId)
    );
    return this.summariesEntry.value$;
  }

  clear(): void {
    this.recordEntry = null;
    this.summariesEntry = null;
  }

  private reuse<T>(entry: Entry<T> | null, key: string, load: () => Observable<T>): Entry<T> {
    if (entry && entry.key === key && entry.expires > Date.now()) return entry;

    const fresh: Entry<T> = { key, expires: Date.now() + TTL_MS, value$: load() };
    fresh.value$ = fresh.value$.pipe(
      catchError((error) => {
        // Forget a failure, so the page's retry asks again.
        fresh.expires = 0;
        return throwError(() => error);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    return fresh;
  }
}
