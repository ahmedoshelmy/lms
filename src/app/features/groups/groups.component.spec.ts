import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it, vi } from 'vitest';
import { GROUP_STATUS } from '../../core/interfaces/Group';
import { Role } from '../../core/interfaces/Role';
import { AuthService } from '../../core/services/auth.service';
import { LmsService } from '../../core/services/lms.service';
import { NotificationService } from '../../core/services/notification.service';
import { GroupsComponent } from './groups.component';

describe('GroupsComponent creating a group', () => {
  it('starts the new group as Running, a status the API has', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        // Every read answers with nothing.
        { provide: LmsService, useValue: new Proxy({}, { get: () => () => of([]) }) },
        { provide: NotificationService, useValue: { showWarn: vi.fn(), showSuccess: vi.fn() } },
        {
          provide: AuthService,
          useValue: { currentUser: signal({ id: 1, role: Role.Admin }), hasRole: () => true },
        },
      ],
    });
    const page = TestBed.createComponent(GroupsComponent).componentInstance;

    page.openCreateModal();

    expect(page.formStatus).toBe(GROUP_STATUS['Running']);
  });
});

describe('GroupsComponent counting what each group has left', () => {
  function render(groups: unknown[]) {
    const getSchedule = vi.fn(() => of([]));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LmsService,
          useValue: new Proxy(
            { getGroups: () => of(groups), getSchedule },
            {
              get: (target, key) =>
                (target as Record<string | symbol, unknown>)[key] ?? (() => of([])),
            }
          ),
        },
        { provide: NotificationService, useValue: { showWarn: vi.fn(), showSuccess: vi.fn() } },
        {
          provide: AuthService,
          useValue: { currentUser: signal({ id: 1, role: Role.Admin }), hasRole: () => true },
        },
      ],
    });
    const page = TestBed.createComponent(GroupsComponent).componentInstance;
    page.loadGroups();
    return { page, getSchedule };
  }

  it("takes the server's count, without downloading the timetable", () => {
    const group = { id: 3, name: 'G', courses: [], upcomingSessions: 7 };
    const { page, getSchedule } = render([group]);

    expect(getSchedule).not.toHaveBeenCalled();
    expect(page.getRemainingSessions(group as never)).toBe(7);
  });

  it('falls back to the courses, never to the timetable, when nothing is still to come', () => {
    const group = {
      id: 3,
      name: 'G',
      upcomingSessions: 0,
      courses: [{ totalSessions: 12, currentSessionNumber: 9, status: 'Active' }],
    };
    const { page, getSchedule } = render([group]);

    expect(getSchedule).not.toHaveBeenCalled();
    expect(page.getRemainingSessions(group as never)).toBeGreaterThan(0);
  });
});

describe('GroupsComponent saving', () => {
  function setUp() {
    const notify = { showWarn: vi.fn(), showSuccess: vi.fn(), showError: vi.fn() };
    const createGroup = vi.fn(() => of({ id: 9, name: 'PY-090' }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LmsService,
          useValue: new Proxy(
            { createGroup },
            {
              get: (target, key) =>
                (target as Record<string | symbol, unknown>)[key] ?? (() => of([])),
            }
          ),
        },
        { provide: NotificationService, useValue: notify },
        {
          provide: AuthService,
          useValue: { currentUser: signal({ id: 1, role: Role.Admin }), hasRole: () => true },
        },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const page = TestBed.createComponent(GroupsComponent).componentInstance;
    return { page, notify, createGroup };
  }

  it('does not announce classes on the timetable when none were asked for', () => {
    const { page, notify } = setUp();
    page.openCreateModal();
    page.formAutoGenerateSessions.set(false);

    page.executeSaveGroup();

    const message = notify.showSuccess.mock.calls[0][0] as string;
    expect(message).toContain('not been generated');
    expect(message).not.toContain('on the timetable');
  });

  it('stops the spinner when there is no group to save to', () => {
    const { page } = setUp();
    page.modalMode.set('edit');
    page.selectedGroupId.set(null as never);

    page.executeSaveGroup();

    expect(page.saving()).toBe(false);
  });
});

describe('GroupsComponent deleting a group that has taught', () => {
  it('keeps the group listed and closes the question when the server refuses', () => {
    const deleteGroup = vi.fn(() =>
      throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'Archive it.' } }))
    );
    const getGroups = vi.fn(() => of([]));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LmsService,
          useValue: new Proxy(
            { deleteGroup, getGroups },
            {
              get: (target, key) =>
                (target as Record<string | symbol, unknown>)[key] ?? (() => of([])),
            }
          ),
        },
        { provide: NotificationService, useValue: { showWarn: vi.fn(), showSuccess: vi.fn() } },
        {
          provide: AuthService,
          useValue: { currentUser: signal({ id: 1, role: Role.Admin }), hasRole: () => true },
        },
      ],
    });
    const page = TestBed.createComponent(GroupsComponent).componentInstance;
    page.groupToDelete.set({ id: 3, name: 'PY-084' } as never);
    page.showDeleteConfirmModal.set(true);

    page.deleteGroup();

    expect(deleteGroup).toHaveBeenCalledWith(3);
    expect(page.showDeleteConfirmModal()).toBe(false);
    expect(page.saving()).toBe(false);
    expect(getGroups).not.toHaveBeenCalled();
  });
});
