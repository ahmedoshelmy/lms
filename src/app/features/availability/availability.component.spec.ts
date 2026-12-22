import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { InstructorTimeOff } from '../../core/interfaces/Availability';
import { Role } from '../../core/interfaces/Role';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { LmsService } from '../../core/services/lms.service';
import { NotificationService } from '../../core/services/notification.service';
import { AvailabilityComponent } from './availability.component';

const OFF: InstructorTimeOff = {
  id: 1,
  instructorId: 3,
  instructorName: 'Mona',
  fromDate: '2026-12-20',
  toDate: '2026-12-21',
  startTime: null,
  endTime: null,
  leaveType: 'Sick',
  reason: 'Flu',
  days: 2,
  conflictingSessionCount: 0,
};

function setUp(role: Role, overrides: Record<string, unknown> = {}) {
  const lms = {
    getRooms: vi.fn(() => of([])),
    getAvailabilityRequests: vi.fn(() => of([])),
    getLeaveSummary: vi.fn(() => of({ rows: [], decisions: [] })),
    getInstructors: vi.fn(() => of([{ id: 3, name: 'Mona', role: Role.Instructor }])),
    getInstructorAvailability: vi.fn(() => of([])),
    getTimeOff: vi.fn<(id?: number, from?: string, to?: string) => unknown>(() => of([OFF])),
    getSchedule: vi.fn<
      (from?: Date, to?: Date, groupId?: number, instructorId?: number) => unknown
    >(() => of([])),
    ...overrides,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: LmsService, useValue: lms },
      { provide: NotificationService, useValue: { showSuccess: vi.fn() } },
      { provide: ConfirmService, useValue: { ask: vi.fn() } },
      { provide: AuthService, useValue: { hasRole: (r: Role) => r === role, getUserId: () => 7 } },
    ],
  });
  const fixture = TestBed.createComponent(AvailabilityComponent);
  fixture.detectChanges();
  return {
    fixture,
    page: fixture.componentInstance,
    lms,
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('AvailabilityComponent', () => {
  it("asks only for the chosen instructor's classes, not the whole school's", () => {
    const { lms } = setUp(Role.Admin);

    expect(lms.getSchedule.mock.calls.at(-1)![3]).toBe(3);
  });

  it('asks for time off from today, a bounded stretch ahead', () => {
    const { lms } = setUp(Role.Admin);

    const [, from, to] = lms.getTimeOff.mock.calls.at(-1)!;
    expect(from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(to! > from!).toBe(true);
  });

  it('shows the kind of absence and the reason to those allowed to see them', () => {
    const { el } = setUp(Role.Admin);

    expect(el.querySelector('.leave-tag')?.textContent?.trim()).toBe('Sick');
    expect(el.querySelector('.off__reason')?.textContent?.trim()).toBe('Flu');
  });

  it('shows only "Off" when the server keeps the kind and the reason private', () => {
    const { el } = setUp(Role.Sales, {
      getTimeOff: vi.fn(() => of([{ ...OFF, leaveType: null, reason: null }])),
    });

    expect(el.querySelector('.leave-tag')?.textContent?.trim()).toBe('Off');
    expect(el.querySelector('.off__reason')).toBeNull();
  });

  it("says an instructor's week could not be loaded, rather than drawing it empty", () => {
    const { fixture, page, el } = setUp(Role.Admin, {
      getInstructorAvailability: vi.fn(() => throwError(() => new Error('down'))),
    });
    fixture.detectChanges();

    expect(page.instructorFailed()).toBe(true);
    expect(el.querySelector('app-load-error')).not.toBeNull();
  });

  it('keeps a window on its own row when an edit re-sorts the day', () => {
    const hours = (id: number, startTime: string, endTime: string) => ({
      id,
      instructorId: 3,
      instructorName: 'Mona',
      dayOfWeek: 'Saturday',
      startTime,
      endTime,
      roomId: null,
      roomName: null,
      effectiveFrom: '2026-09-01',
      effectiveTo: null,
    });
    const { fixture, page, el } = setUp(Role.Admin, {
      getInstructorAvailability: vi.fn(() =>
        of([hours(1, '10:00:00', '12:00:00'), hours(2, '14:00:00', '16:00:00')])
      ),
    });
    page.startEditing();
    fixture.detectChanges();
    const before = Array.from(el.querySelectorAll('.win--edit'));
    expect(before.length).toBe(2);

    // The morning window moved to 15:00 now sorts second; its inputs go with it.
    page.updateWindow(6, 0, 'startTime', '15:00');
    fixture.detectChanges();
    const after = Array.from(el.querySelectorAll('.win--edit'));

    expect(after[0]).toBe(before[1]);
    expect(after[1]).toBe(before[0]);
  });

  it('says the requests could not be loaded', () => {
    const { page } = setUp(Role.Admin, {
      getAvailabilityRequests: vi.fn(() => throwError(() => new Error('down'))),
    });

    expect(page.requestsFailed()).toBe(true);
  });

  it('saves a room’s check-in location as pasted from a map', () => {
    const room = {
      id: 4,
      name: 'Dokki',
      branch: 'Dokki',
      parallelCapacity: 2,
      overflowCapacity: null,
      studentCapacity: 8,
      isVirtual: false,
      isExternal: false,
      isActive: true,
    };
    const updateRoom = vi.fn(() => of(room));
    const { page } = setUp(Role.Admin, { getRooms: vi.fn(() => of([room])), updateRoom });

    page.openRoomDialog(room);
    expect(page.roomPlace()).toBe('');
    page.roomPlace.set('Dokki branch');
    expect(page.roomError()).toContain('30.0380, 31.2120');

    page.roomPlace.set('30.03801, 31.21203');
    page.roomForm.set({ ...page.roomForm(), checkInRadiusMetres: 120 });
    page.saveRoom();

    expect(updateRoom).toHaveBeenCalledWith(
      4,
      expect.objectContaining({ latitude: 30.03801, longitude: 31.21203, checkInRadiusMetres: 120 })
    );
  });
});
