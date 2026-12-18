import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NotificationFeed } from '../interfaces/Notification';
import { SILENT_REQUEST } from '../interceptors/silent-statuses.token';
import { AuthService } from './auth.service';
import { LmsService } from './lms.service';
import { NotificationCenterService } from './notification-center.service';

const URL = 'https://api.test/notifications';
const feed = { items: [], unreadCount: 3 } as unknown as NotificationFeed;

describe('NotificationCenterService', () => {
  const loggedIn = signal(true);
  let userId: number | null;
  let http: HttpTestingController;
  let bell: NotificationCenterService;

  beforeEach(() => {
    loggedIn.set(true);
    userId = 7;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LmsService, useValue: { getApiUrl: () => 'https://api.test' } },
        { provide: AuthService, useValue: { isLoggedIn: loggedIn, getUserId: () => userId } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    bell = TestBed.inject(NotificationCenterService);
  });

  afterEach(() => bell.clear());

  it('polls as a background request, which the error interceptor keeps quiet', () => {
    const req = http.expectOne(URL);

    expect(req.request.context.get(SILENT_REQUEST)).toBe(true);
    req.flush(feed);
    expect(bell.unreadCount()).toBe(3);
  });

  it('drops a poll answered after signing out', () => {
    const req = http.expectOne(URL);

    loggedIn.set(false);
    userId = null;
    req.flush(feed);

    expect(bell.unreadCount()).toBe(0);
  });

  it('cancels the poll in flight when cleared on sign-out', () => {
    const req = http.expectOne(URL);

    bell.clear();

    expect(req.cancelled).toBe(true);
  });
});
