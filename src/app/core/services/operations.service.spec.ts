import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { OutstandingWork } from '../interfaces/Operations';
import { Role } from '../interfaces/Role';
import { SILENT_REQUEST } from '../interceptors/silent-statuses.token';
import { AuthService } from './auth.service';
import { LmsService } from './lms.service';
import { OperationsService } from './operations.service';

const URL = 'https://api.test/operations/outstanding';
const work = { any: true, myRegisters: [] } as unknown as OutstandingWork;

/**
 * The outstanding-work list is asked for in the background, on page changes.
 * It used to be asked for on every page, for every role, and an answer that
 * arrived after signing out was kept for the next person.
 */
describe('OperationsService', () => {
  let role: Role;
  let userId: number | null;
  const loggedIn = signal(true);
  let http: HttpTestingController;
  let service: OperationsService;

  beforeEach(() => {
    role = Role.Instructor;
    userId = 7;
    loggedIn.set(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LmsService, useValue: { getApiUrl: () => 'https://api.test' } },
        {
          provide: AuthService,
          useValue: {
            isLoggedIn: loggedIn,
            getUserId: () => userId,
            hasAnyRole: (roles: Role[]) => roles.includes(role),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(OperationsService);
  });

  it('asks quietly: a failure is not toasted over the page', () => {
    service.refresh();

    const req = http.expectOne(URL);
    expect(req.request.context.get(SILENT_REQUEST)).toBe(true);
    req.flush(work);
    expect(service.work()).toEqual(work);
  });

  it('does not ask for a student or for sales at all', () => {
    for (const r of [Role.Student, Role.Sales]) {
      role = r;
      service.refresh();
      service.navigated(Date.now() + 10 * 60_000);
    }

    http.expectNone(URL);
  });

  it('asks again on navigation at most every 30 seconds', () => {
    const start = Date.now();
    service.refresh();
    http.expectOne(URL).flush(work);

    service.navigated(start + 5_000);
    http.expectNone(URL);

    service.navigated(start + OperationsService.NavigationRefreshMs + 1);
    http.expectOne(URL).flush(work);
  });

  it('asks straight away when they come back from dealing with one, or save a register', () => {
    service.refresh();
    http.expectOne(URL).flush(work);

    service.startWorkingOn(12);
    service.navigated(Date.now());
    http.expectOne(URL).flush(work);
    expect(service.workingOn()).toBeNull();

    service.registerSaved();
    http.expectOne(URL).flush(work);
  });

  it('keeps only the newest answer', () => {
    service.refresh();
    const first = http.expectOne(URL);
    service.registerSaved();

    expect(first.cancelled).toBe(true);
    http.expectOne(URL).flush(work);
  });

  it('drops an answer that arrives after signing out', () => {
    service.refresh();
    const req = http.expectOne(URL);

    loggedIn.set(false);
    userId = null;
    req.flush(work);

    expect(service.work()).toBeNull();
  });

  it('cancels the question on sign-out', () => {
    service.refresh();
    const req = http.expectOne(URL);

    service.clear();

    expect(req.cancelled).toBe(true);
    expect(service.work()).toBeNull();
  });
});
