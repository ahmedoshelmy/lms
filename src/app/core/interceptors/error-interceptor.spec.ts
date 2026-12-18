import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { NotificationService } from '../services/notification.service';
import { REPEAT_QUIET_MS, RepeatFilter, errorInterceptor, errorMessage } from './error-interceptor';
import { silentRequest } from './silent-statuses.token';

describe('errorMessage', () => {
  it("uses the server's own message when there is one", () => {
    expect(
      errorMessage(new HttpErrorResponse({ status: 409, error: { message: 'Room is full.' } }))
    ).toBe('Room is full.');
  });

  it('says the server could not be reached when the request never arrived', () => {
    expect(errorMessage(new HttpErrorResponse({ status: 0 }))).toContain(
      'Could not reach the server'
    );
  });

  it("prefers that over the browser's own wording for a failed fetch", () => {
    // fetch() failures carry a TypeError whose message is "Failed to fetch".
    const offline = new HttpErrorResponse({ status: 0, error: new TypeError('Failed to fetch') });

    expect(errorMessage(offline)).toContain('Could not reach the server');
  });

  it('falls back to a general message otherwise', () => {
    expect(errorMessage(new HttpErrorResponse({ status: 500 }))).toBe('Something went wrong');
  });
});

describe('RepeatFilter', () => {
  it('shows a burst of the same message once', () => {
    const filter = new RepeatFilter();

    expect(filter.shouldShow('Could not reach the server', 1_000)).toBe(true);
    expect(filter.shouldShow('Could not reach the server', 1_200)).toBe(false);
    expect(filter.shouldShow('Could not reach the server', 1_400)).toBe(false);
  });

  it('shows a different message straight away', () => {
    const filter = new RepeatFilter();
    filter.shouldShow('Room is full.', 1_000);

    expect(filter.shouldShow('Group not found.', 1_100)).toBe(true);
  });

  it('shows the same message again once things have been quiet', () => {
    const filter = new RepeatFilter();
    filter.shouldShow('Room is full.', 1_000);

    expect(filter.shouldShow('Room is full.', 1_000 + REPEAT_QUIET_MS + 1)).toBe(true);
  });
});

describe('errorInterceptor', () => {
  function setUp() {
    const showError = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: NotificationService, useValue: { showError } },
      ],
    });
    return {
      http: TestBed.inject(HttpClient),
      backend: TestBed.inject(HttpTestingController),
      showError,
    };
  }

  it('says nothing about a background request that fails, but still fails it', () => {
    const { http, backend, showError } = setUp();
    let failed = false;
    http.get('/api/poll', { context: silentRequest() }).subscribe({ error: () => (failed = true) });

    backend
      .expectOne('/api/poll')
      .flush({ message: 'Background poll broke.' }, { status: 503, statusText: 'Unavailable' });

    expect(failed).toBe(true);
    expect(showError).not.toHaveBeenCalled();
  });

  it('still reports the same failure on an ordinary request', () => {
    const { http, backend, showError } = setUp();
    http.get('/api/page').subscribe({ error: () => undefined });

    backend
      .expectOne('/api/page')
      .flush({ message: 'Page load broke.' }, { status: 503, statusText: 'Unavailable' });

    expect(showError).toHaveBeenCalledWith('Page load broke.');
  });
});
