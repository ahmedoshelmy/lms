import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { SessionHistoryFilter } from '../../core/interfaces/History';
import { toIsoDate } from '../../core/utils/date.utils';
import { AuthService } from '../../core/services/auth.service';
import { LmsService } from '../../core/services/lms.service';
import { NotificationService } from '../../core/services/notification.service';
import { HistoryComponent } from './history.component';

describe('HistoryComponent', () => {
  it('says the history could not be loaded, rather than that there is none', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LmsService,
          useValue: {
            getCourses: () => of([]),
            getAllGroupsHistory: () => throwError(() => new Error('down')),
            getSessionHistory: () => of([]),
          },
        },
        { provide: NotificationService, useValue: {} },
        { provide: AuthService, useValue: { hasRole: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(HistoryComponent);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('Group history could not be loaded');
    expect(text).not.toContain('No group course history records found');
  });
});

describe('HistoryComponent session log', () => {
  function render() {
    const getSessionHistory = vi.fn<(filter?: SessionHistoryFilter) => Observable<unknown[]>>(() =>
      of([])
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LmsService,
          useValue: {
            getCourses: () => of([]),
            getAllGroupsHistory: () => of([]),
            getSessionHistory,
          },
        },
        { provide: NotificationService, useValue: {} },
        { provide: AuthService, useValue: { hasRole: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(HistoryComponent);
    fixture.detectChanges();
    return { page: fixture.componentInstance, getSessionHistory };
  }

  const daysAgo = (days: number) => {
    const d = new Date();
    return toIsoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() - days));
  };

  it('asks for the last 90 days by name, as a local date', () => {
    const { getSessionHistory } = render();

    expect(getSessionHistory.mock.calls.at(-1)![0]!.from).toBe(daysAgo(90));
  });

  it('reaches another 90 days back on request', () => {
    const { page, getSessionHistory } = render();

    page.showEarlier();

    expect(getSessionHistory.mock.calls.at(-1)![0]!.from).toBe(daysAgo(180));
  });

  it('takes a day picked in the Since box, and ignores anything else', () => {
    const { page, getSessionHistory } = render();
    const asked = getSessionHistory.mock.calls.length;

    page.setHistoryFrom('not a date');
    expect(getSessionHistory).toHaveBeenCalledTimes(asked);

    page.setHistoryFrom('2025-01-01');
    expect(getSessionHistory.mock.calls.at(-1)![0]!.from).toBe('2025-01-01');
  });
});
