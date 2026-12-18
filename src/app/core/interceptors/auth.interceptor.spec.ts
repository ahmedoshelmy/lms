import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { authInterceptor, isApiRequest } from './auth.interceptor';
import { AuthService } from '../services/auth.service';

const API = 'https://mv-api.inite.tech/api';
const REFRESH_URL = `${API}/auth/refresh`;

/**
 * What happens to a tab that was left open until its token went stale.
 *
 * The case that matters is the refusal: a refresh the server turns down used
 * to end every waiting request without an answer, which is not an error
 * anybody handles. Spinners spun, the bell's "one request at a time" guard
 * never reopened, and the only way out was to reload the page.
 */
describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: { token: string | null; loggedOut: boolean } & Partial<AuthService>;

  beforeEach(() => {
    auth = {
      token: 'stale',
      loggedOut: false,
      getAccessToken(): string | null {
        return auth.token;
      },
      setAccessToken(token: string): void {
        auth.token = token;
      },
      logout(): void {
        auth.loggedOut = true;
      },
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: { url: '/schedule', navigate: () => Promise.resolve(true) } },
      ],
    });

    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  it('refreshes and retries the request that expired', async () => {
    let body: unknown = null;
    http.get(`${API}/sessions`).subscribe((data) => (body = data));

    backend.expectOne(`${API}/sessions`).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(REFRESH_URL).flush({ accessToken: 'fresh' });

    const retry = backend.expectOne(`${API}/sessions`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer fresh');
    retry.flush({ ok: true });

    expect(body).toEqual({ ok: true });
    expect(auth.token).toBe('fresh');
  });

  it('fails the request when the refresh is refused, rather than leaving it open', async () => {
    let settled = false;
    let status = 0;

    http.get(`${API}/sessions`).subscribe({
      next: () => (settled = true),
      error: (error) => {
        settled = true;
        status = error.status;
      },
      complete: () => (settled = true),
    });

    backend.expectOne(`${API}/sessions`).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(REFRESH_URL).flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(settled).toBe(true);
    expect(status).toBe(401);
    expect(auth.loggedOut).toBe(true);
  });

  it('asks for one refresh however many requests expired together', () => {
    http.get(`${API}/sessions`).subscribe({ error: () => undefined });
    http.get(`${API}/groups`).subscribe({ error: () => undefined });

    backend.expectOne(`${API}/sessions`).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(`${API}/groups`).flush(null, { status: 401, statusText: 'Unauthorized' });

    // One question, not two: expectOne fails outright if the second request
    // started its own refresh.
    backend.expectOne(REFRESH_URL).flush({ accessToken: 'fresh' });

    backend.expectOne(`${API}/sessions`).flush({});
    backend.expectOne(`${API}/groups`).flush({});
  });

  it('can refresh again after a refusal', () => {
    http.get(`${API}/sessions`).subscribe({ error: () => undefined });
    backend.expectOne(`${API}/sessions`).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(REFRESH_URL).flush(null, { status: 401, statusText: 'Unauthorized' });

    // The first refusal used to leave the door shut: nothing afterwards could
    // ask again, so the tab stayed broken until it was reloaded.
    http.get(`${API}/groups`).subscribe({ error: () => undefined });
    backend.expectOne(`${API}/groups`).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(REFRESH_URL).flush({ accessToken: 'fresh' });
    backend.expectOne(`${API}/groups`).flush({});
  });

  it('keeps the session when the refresh is turned away by the rate limit (429)', () => {
    let status = 0;
    let message = '';
    http.get(`${API}/sessions`).subscribe({
      error: (error) => {
        status = error.status;
        message = error.error?.message ?? '';
      },
    });

    backend.expectOne(`${API}/sessions`).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend
      .expectOne(REFRESH_URL)
      .flush({ message: 'Too many requests.' }, { status: 429, statusText: 'Too Many Requests' });

    // That request fails; the session does not end.
    expect(status).toBe(429);
    expect(message).toBe('Too many requests.');
    expect(auth.loggedOut).toBe(false);
    expect(auth.token).toBe('stale');

    // And the next expiry can ask again.
    http.get(`${API}/groups`).subscribe({ error: () => undefined });
    backend.expectOne(`${API}/groups`).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(REFRESH_URL).flush({ accessToken: 'fresh' });
    backend.expectOne(`${API}/groups`).flush({});
    expect(auth.token).toBe('fresh');
  });

  it('sends the token and the cookie to the API only', () => {
    auth.token = 'secret';
    http.get(`${API}/sessions`).subscribe();
    http.get('https://elsewhere.example/file.json').subscribe();

    const own = backend.expectOne(`${API}/sessions`);
    expect(own.request.headers.get('Authorization')).toBe('Bearer secret');
    expect(own.request.withCredentials).toBe(true);
    own.flush({});

    const other = backend.expectOne('https://elsewhere.example/file.json');
    expect(other.request.headers.has('Authorization')).toBe(false);
    expect(other.request.withCredentials).toBe(false);
    other.flush({});
  });

  it('does not try to refresh for a 401 from somewhere else', () => {
    let status = 0;
    http.get('https://elsewhere.example/x').subscribe({ error: (e) => (status = e.status) });
    backend
      .expectOne('https://elsewhere.example/x')
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    backend.expectNone(REFRESH_URL);
    expect(status).toBe(401);
    expect(auth.loggedOut).toBe(false);
  });
});

describe('isApiRequest', () => {
  it('matches the API address and the paths beneath it', () => {
    expect(isApiRequest('https://api.example/api', 'https://api.example/api')).toBe(true);
    expect(isApiRequest('https://api.example/api/groups', 'https://api.example/api/')).toBe(true);
    expect(isApiRequest('https://api.example/api?x=1', 'https://api.example/api')).toBe(true);
  });

  it('does not match an address that only begins the same way', () => {
    expect(isApiRequest('https://api.example/api.evil.example/x', 'https://api.example/api')).toBe(
      false
    );
    expect(isApiRequest('https://api.example/apix', 'https://api.example/api')).toBe(false);
    expect(isApiRequest('/assets/font.ttf', 'https://api.example/api')).toBe(false);
  });
});
