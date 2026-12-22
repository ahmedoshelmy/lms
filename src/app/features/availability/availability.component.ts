import {
  Component,
  OnInit,
  computed,
  inject,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { DialogModule } from 'primeng/dialog';
import { LmsService } from '../../core/services/lms.service';
import {
  DEFAULT_RADIUS_METRES,
  formatCoordinates,
  parseCoordinates,
} from '../../core/utils/check-in.utils';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { Role } from '../../core/interfaces/Role';
import { User } from '../../core/interfaces/User';
import {
  AvailabilityRequest,
  AvailabilityWindowInput,
  InstructorAvailability,
  InstructorTimeOff,
  REQUEST_TYPE_LABELS,
  LEAVE_TYPES,
  LeaveSummary,
  LeaveType,
  Room,
  UpsertRoom,
  WEEKDAYS,
  shortTime,
  toDayNumber,
} from '../../core/interfaces/Availability';
import { ScheduleSession } from '../../core/interfaces/ScheduleSession';
import { ClockFormatService } from '../../core/services/clock-format.service';
import { toIsoDate, toIsoMonth, todayIsoDate } from '../../core/utils/date.utils';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { latestRequest } from '../../core/utils/latest-request';
import { RowKeys } from '../../core/utils/row-keys';
import { ConfirmService } from '../../core/services/confirm.service';
import { isCancelledStatus } from '../../core/utils/session-slots.utils';

/**
 * Half-hour marks from 08:00 to 22:30.
 *
 * The list stopped at 21:00, which is where the schedule board's grid ends,
 * not where the school's evening does: a class starting at nine runs to half
 * past ten, and there was no way to say so.
 */
function buildTimeOptions(): string[] {
  const out: string[] = [];
  for (let minutes = 8 * 60; minutes <= 22 * 60 + 30; minutes += 30) {
    out.push(
      `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
    );
  }
  return out;
}

/**
 * Who works when, and the requests to change it.
 *
 * The same page serves three roles, because they are looking at one picture from
 * different sides: operations edits it, instructors ask to change their own part
 * of it, and sales reads it to find a slot and asks for an hour when there is
 * none.
 */
@Component({
  selector: 'app-availability',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [FormsModule, ProgressSpinnerModule, DialogModule, LoadErrorComponent],
  templateUrl: './availability.component.html',
  styleUrl: './availability.component.scss',
})
export class AvailabilityComponent implements OnInit {
  private readonly lms = inject(LmsService);
  private readonly availabilityRequest = latestRequest();
  private readonly timeOffRequest = latestRequest();
  private readonly sessionsRequest = latestRequest();
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotificationService);
  private readonly confirm = inject(ConfirmService);

  readonly weekdays = WEEKDAYS;
  readonly leaveTypes = LEAVE_TYPES;
  readonly timeOptions = buildTimeOptions();
  readonly typeLabels = REQUEST_TYPE_LABELS;
  /** Times read as 16:30 or 4:30 pm, whichever the reader chose. */
  protected readonly clockFormat = inject(ClockFormatService);

  /** For display. The raw form of it still fills the time inputs. */
  readonly shortTime = this.clockFormat.clock;

  readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));
  readonly isSales = computed(() => this.auth.hasRole(Role.Sales));
  readonly isInstructor = computed(() => this.auth.hasRole(Role.Instructor));

  readonly instructors = signal<User[]>([]);
  readonly rooms = signal<Room[]>([]);
  readonly availability = signal<InstructorAvailability[]>([]);
  readonly timeOff = signal<InstructorTimeOff[]>([]);
  readonly requests = signal<AvailabilityRequest[]>([]);
  /** What the instructor is actually booked for, laid over the declared week. */
  readonly sessions = signal<ScheduleSession[]>([]);

  readonly selectedInstructorId = signal<number | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);

  /**
   * The selected instructor's week, time off or classes could not be loaded.
   * Said, rather than drawn as a week with nothing declared and nothing booked.
   */
  readonly instructorFailed = signal(false);
  /** The request queue could not be loaded; said, rather than shown as empty. */
  readonly requestsFailed = signal(false);

  /** The week being edited, as a working copy until it is saved or sent. */
  readonly draft = signal<AvailabilityWindowInput[]>([]);
  /** Keys for the windows on show, kept by a window through its edits. */
  readonly windowKeys = new RowKeys();
  readonly editing = signal(false);

  readonly capacityDraft = signal<number | null>(null);
  readonly editingCapacity = signal(false);

  readonly showTimeOffDialog = signal(false);
  readonly showSlotDialog = signal(false);
  readonly showDecisionDialog = signal(false);

  // ── Request forms ────────────────────────────────────────────────────────
  readonly timeOffForm = signal({
    fromDate: '',
    toDate: '',
    reason: '',
    leaveType: 'Holiday' as LeaveType,
    partial: false,
    startTime: '09:00',
    endTime: '13:00',
  });
  readonly slotForm = signal({
    instructorId: 0,
    dayOfWeek: 1,
    startTime: '16:00',
    endTime: '17:30',
    roomId: null as number | null,
    fromDate: '',
    reason: '',
  });
  readonly decision = signal<{
    request: AvailabilityRequest;
    approve: boolean;
    note: string;
  } | null>(null);

  readonly selectedInstructor = computed(() =>
    this.instructors().find((i) => i.id === this.selectedInstructorId())
  );

  /**
   * The selected instructor's week: the hours they have declared, and the
   * sessions actually booked into them. Seeing both is the point — a declared
   * window with nothing in it is what sales can sell, and a session outside
   * every window is a sign the declared hours are wrong.
   */
  readonly weekGrid = computed(() => {
    const windows = this.editing() ? this.draft() : this.currentWindows();
    const booked = this.bookedByDay();

    return this.weekdays.map((name, day) => {
      const dayWindows = windows
        .filter((w) => w.dayOfWeek === day)
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      const dayBooked = booked.get(day) ?? [];

      return {
        day,
        name,
        windows: dayWindows,
        booked: dayBooked,
        /** Booked outside every declared window — the hours nobody has recorded. */
        unaccounted: dayBooked.filter(
          (b) => !dayWindows.some((w) => b.start >= w.startTime && b.end <= w.endTime)
        ).length,
      };
    });
  });

  /**
   * The weekly slots this instructor teaches, from the sessions on the books.
   * Identical times are collapsed into one entry: the grid is a picture of a
   * typical week, not a list of dates.
   */
  readonly bookedByDay = computed(() => {
    const byDay = new Map<number, { start: string; end: string; label: string }[]>();

    for (const session of this.sessions()) {
      if (!session.startsAt) continue;
      if (isCancelledStatus(session.status)) continue;

      const startsAt = new Date(session.startsAt);
      const endsAt = session.endsAt ? new Date(session.endsAt) : startsAt;
      const day = startsAt.getDay();
      const start = this.clockOf(startsAt);
      const end = this.clockOf(endsAt);
      const label = session.groupName || session.topic || 'Session';

      // The same group recurs every week, so one entry per weekly slot rather
      // than one per occurrence.
      const slots = byDay.get(day) ?? [];
      if (!slots.some((s) => s.start === start && s.end === end && s.label === label)) {
        slots.push({ start, end, label });
      }
      byDay.set(day, slots);
    }

    for (const slots of byDay.values()) {
      slots.sort((a, b) => a.start.localeCompare(b.start));
    }
    return byDay;
  });

  /** Sessions this instructor teaches outside any hours they have declared. */
  readonly unaccountedTotal = computed(() =>
    this.weekGrid().reduce((total, day) => total + day.unaccounted, 0)
  );

  readonly currentWindows = computed<AvailabilityWindowInput[]>(() =>
    this.availability().map((a) => ({
      dayOfWeek: toDayNumber(a.dayOfWeek),
      startTime: shortTime(a.startTime),
      endTime: shortTime(a.endTime),
      roomId: a.roomId,
    }))
  );

  /** Hours a week, which is the number operations actually plans against. */
  readonly weeklyHours = computed(() => {
    const windows = this.editing() ? this.draft() : this.currentWindows();
    const minutes = windows.reduce(
      (total, w) => total + this.minutesBetween(w.startTime, w.endTime),
      0
    );
    return Math.round((minutes / 60) * 10) / 10;
  });

  readonly pendingRequests = computed(() => this.requests().filter((r) => r.status === 'Pending'));
  readonly decidedRequests = computed(() => this.requests().filter((r) => r.status !== 'Pending'));

  ngOnInit(): void {
    this.loadRooms();
    this.loadRequests();
    if (this.isAdmin()) {
      this.loadSummary();
    }

    if (this.isAdmin() || this.isSales()) {
      this.loadInstructors();
    } else {
      const me = this.auth.getUserId();
      if (me) {
        this.selectedInstructorId.set(me);
        this.loadForInstructor(me);
      }
    }
  }

  // ── Loading ──────────────────────────────────────────────────────────────

  private loadInstructors(): void {
    this.lms.getInstructors().subscribe({
      next: (users) => {
        const list = users || [];
        this.instructors.set(list);
        if (list.length) {
          this.selectedInstructorId.set(list[0].id);
          this.loadForInstructor(list[0].id);
        }
      },
      error: () => undefined, // Already reported by the error interceptor.
    });
  }

  loadRooms(): void {
    this.lms.getRooms().subscribe({
      next: (rooms) => this.rooms.set(rooms || []),
      error: () => undefined, // Already reported by the error interceptor.
    });
  }

  loadForInstructor(instructorId: number): void {
    this.loading.set(true);
    this.editing.set(false);
    this.instructorFailed.set(false);

    this.lms
      .getInstructorAvailability(instructorId)
      .pipe(this.availabilityRequest.latest())
      .subscribe({
        next: (windows) => {
          this.availability.set(windows || []);
          this.loading.set(false);
        },
        error: () => {
          this.availability.set([]);
          this.instructorFailed.set(true);
          this.loading.set(false);
        },
      });

    // Booked from today, six months ahead: what is still to be worked
    // around. The server assumes the same, but the page says what it shows.
    const from = new Date();
    const to = new Date(from);
    to.setMonth(to.getMonth() + 6);

    this.lms
      .getTimeOff(instructorId, toIsoDate(from), toIsoDate(to))
      .pipe(this.timeOffRequest.latest())
      .subscribe({
        next: (off) => this.timeOff.set(off || []),
        error: () => {
          this.timeOff.set([]);
          this.instructorFailed.set(true);
        },
      });

    this.loadSessions(instructorId);
  }

  retryInstructor(): void {
    const id = this.selectedInstructorId();
    if (id) this.loadForInstructor(id);
  }

  /**
   * Four weeks of the instructor's sessions. Long enough to catch a fortnightly
   * group, short enough that a long-finished course does not show as a booking.
   *
   * Only theirs: it used to download the whole school's four weeks on every
   * switch of instructor and keep one person's. The server honours
   * instructorId for an admin; everyone else is already given only their own.
   */
  private loadSessions(instructorId: number): void {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date(from);
    to.setDate(to.getDate() + 28);

    this.lms
      .getSchedule(from, to, undefined, this.isAdmin() ? instructorId : undefined)
      .pipe(this.sessionsRequest.latest())
      .subscribe({
        next: (sessions) =>
          this.sessions.set((sessions || []).filter((s) => s.instructorId === instructorId)),
        error: () => {
          this.sessions.set([]);
          this.instructorFailed.set(true);
        },
      });
  }

  loadRequests(): void {
    this.requestsFailed.set(false);
    this.lms.getAvailabilityRequests().subscribe({
      next: (requests) => this.requests.set(requests || []),
      error: () => {
        this.requests.set([]);
        this.requestsFailed.set(true);
      },
    });
  }

  /** The agreed weekly limit for the selected instructor, in hours. */
  readonly capacityHours = computed(() => {
    const minutes = this.selectedInstructor()?.weeklyCapacityMinutes;
    return minutes ? Math.round((minutes / 60) * 10) / 10 : null;
  });

  startEditingCapacity(): void {
    this.capacityDraft.set(this.capacityHours());
    this.editingCapacity.set(true);
  }

  saveCapacity(): void {
    const instructorId = this.selectedInstructorId();
    if (!instructorId) return;

    const hours = this.capacityDraft();
    this.saving.set(true);
    this.lms.setInstructorCapacity(instructorId, hours && hours > 0 ? hours : null).subscribe({
      next: () => {
        // Kept on the instructor record, so the local copy has to move with it
        // or the gauge keeps showing the old number.
        this.instructors.update((list) =>
          list.map((i) =>
            i.id === instructorId
              ? { ...i, weeklyCapacityMinutes: hours && hours > 0 ? Math.round(hours * 60) : null }
              : i
          )
        );
        this.editingCapacity.set(false);
        this.saving.set(false);
        this.notify.showSuccess(
          hours && hours > 0 ? `Limit set to ${hours} hours a week.` : 'Weekly limit removed.'
        );
      },
      error: () => this.saving.set(false),
    });
  }

  onInstructorChange(id: number): void {
    this.selectedInstructorId.set(id);
    this.loadForInstructor(id);
  }

  // ── Editing the week ─────────────────────────────────────────────────────

  startEditing(): void {
    this.draft.set(this.currentWindows().map((w) => ({ ...w })));
    this.editing.set(true);
  }

  cancelEditing(): void {
    this.editing.set(false);
    this.draft.set([]);
  }

  addWindow(day: number): void {
    this.draft.update((windows) => [
      ...windows,
      { dayOfWeek: day, startTime: '16:00', endTime: '18:00', roomId: null },
    ]);
  }

  removeWindow(day: number, index: number): void {
    this.draft.update((windows) => {
      const onDay = windows.filter((w) => w.dayOfWeek === day);
      const target = onDay.sort((a, b) => a.startTime.localeCompare(b.startTime))[index];
      return windows.filter((w) => w !== target);
    });
  }

  updateWindow(
    day: number,
    index: number,
    field: 'startTime' | 'endTime' | 'roomId',
    value: string | number | null
  ): void {
    this.draft.update((windows) => {
      const onDay = windows
        .filter((w) => w.dayOfWeek === day)
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      const target = onDay[index];
      if (!target) return windows;
      return windows.map((w) =>
        w === target
          ? this.windowKeys.carry(w, {
              ...w,
              [field]: field === 'roomId' ? (value === null ? null : Number(value)) : value,
            })
          : w
      );
    });
  }

  /**
   * The same checks the API makes, run before sending so the problem is pointed
   * at rather than described.
   */
  readonly draftError = computed<string | null>(() => {
    const windows = this.draft();
    for (const w of windows) {
      if (w.endTime <= w.startTime) {
        return `${this.weekdays[w.dayOfWeek]} ${w.startTime}–${w.endTime} ends before it starts.`;
      }
    }
    for (let day = 0; day < 7; day++) {
      const onDay = windows
        .filter((w) => w.dayOfWeek === day)
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      for (let i = 1; i < onDay.length; i++) {
        if (onDay[i].startTime < onDay[i - 1].endTime) {
          return `Two ${this.weekdays[day]} windows overlap.`;
        }
      }
    }
    return null;
  });

  /** Admin writes the week outright; an instructor sends the same draft as a request. */
  saveWeek(): void {
    const instructorId = this.selectedInstructorId();
    if (!instructorId || this.draftError()) return;

    this.saving.set(true);
    this.lms.replaceWeeklyAvailability(instructorId, this.draft()).subscribe({
      next: (windows) => {
        this.availability.set(windows || []);
        this.editing.set(false);
        this.saving.set(false);
        this.notify.showSuccess('Weekly hours updated.');
      },
      error: () => this.saving.set(false),
    });
  }

  async proposeWeek(): Promise<void> {
    const instructorId = this.selectedInstructorId();
    if (!instructorId || this.draftError()) return;

    // The app's dialog, not window.prompt(). A reason too short to read used
    // to be dropped without a word; now it says so.
    const reason = await this.confirm.askText({
      header: 'Ask to change your hours',
      message: 'Operations will see this with the new hours and decide.',
      acceptLabel: 'Send for approval',
      input: {
        label: 'Why are you asking?',
        placeholder: 'I start a new job on Tuesday mornings.',
        required: true,
      },
    });
    if (reason === null) return;
    if (reason.length < 3) {
      this.notify.showWarn('Give a reason of a few words, so operations can decide.');
      return;
    }

    this.saving.set(true);
    this.lms.requestAvailabilityChange({ windows: this.draft(), reason }).subscribe({
      next: () => {
        this.editing.set(false);
        this.saving.set(false);
        this.loadRequests();
        this.notify.showSuccess('Sent for approval.');
      },
      error: () => this.saving.set(false),
    });
  }

  // ── Requests ─────────────────────────────────────────────────────────────

  openTimeOffDialog(): void {
    const today = todayIsoDate();
    this.timeOffForm.set({
      fromDate: today,
      toDate: today,
      reason: '',
      leaveType: 'Holiday',
      partial: false,
      startTime: '09:00',
      endTime: '13:00',
    });
    this.showTimeOffDialog.set(true);
  }

  submitTimeOff(): void {
    const form = this.timeOffForm();
    if (!form.fromDate || !form.toDate || form.reason.trim().length < 3) return;

    this.saving.set(true);
    this.lms
      .requestTimeOff(
        {
          fromDate: form.fromDate,
          toDate: form.toDate,
          startTime: form.partial ? form.startTime : null,
          endTime: form.partial ? form.endTime : null,
          leaveType: form.leaveType,
          reason: form.reason.trim(),
        },
        this.isAdmin() ? (this.selectedInstructorId() ?? undefined) : undefined
      )
      .subscribe({
        next: () => {
          this.showTimeOffDialog.set(false);
          this.saving.set(false);
          this.loadRequests();
          this.notify.showSuccess('Time off requested.');
        },
        error: () => this.saving.set(false),
      });
  }

  openSlotDialog(): void {
    this.slotForm.set({
      instructorId: this.selectedInstructorId() ?? this.instructors()[0]?.id ?? 0,
      dayOfWeek: 1,
      startTime: '16:00',
      endTime: '17:30',
      roomId: null,
      fromDate: todayIsoDate(),
      reason: '',
    });
    this.showSlotDialog.set(true);
  }

  submitSlotException(): void {
    const form = this.slotForm();
    if (!form.instructorId || form.reason.trim().length < 3) return;
    if (form.endTime <= form.startTime) {
      this.notify.showError('The slot ends before it starts.');
      return;
    }

    this.saving.set(true);
    this.lms
      .requestSlotException({
        instructorId: form.instructorId,
        dayOfWeek: form.dayOfWeek,
        startTime: form.startTime,
        endTime: form.endTime,
        roomId: form.roomId,
        fromDate: form.fromDate || null,
        reason: form.reason.trim(),
      })
      .subscribe({
        next: () => {
          this.showSlotDialog.set(false);
          this.saving.set(false);
          this.loadRequests();
          this.notify.showSuccess('Slot requested. Operations will decide.');
        },
        error: () => this.saving.set(false),
      });
  }

  openDecision(request: AvailabilityRequest, approve: boolean): void {
    this.decision.set({ request, approve, note: '' });
    this.showDecisionDialog.set(true);
  }

  submitDecision(): void {
    const pending = this.decision();
    if (!pending) return;

    this.saving.set(true);
    const call = pending.approve
      ? this.lms.approveAvailabilityRequest(pending.request.id, pending.note)
      : this.lms.rejectAvailabilityRequest(pending.request.id, pending.note);

    call.subscribe({
      next: () => {
        this.showDecisionDialog.set(false);
        this.saving.set(false);
        this.loadRequests();
        // An approval may have rewritten the week being looked at.
        const instructorId = this.selectedInstructorId();
        if (pending.approve && instructorId) {
          this.loadForInstructor(instructorId);
        }
        this.notify.showSuccess(pending.approve ? 'Approved.' : 'Rejected.');
      },
      error: () => this.saving.set(false),
    });
  }

  withdraw(request: AvailabilityRequest): void {
    this.lms.withdrawAvailabilityRequest(request.id).subscribe({
      next: () => {
        this.loadRequests();
        this.notify.showSuccess('Request withdrawn.');
      },
    });
  }

  canWithdraw(request: AvailabilityRequest): boolean {
    return request.status === 'Pending' && request.requestedById === this.auth.getUserId();
  }

  // ── Monthly leave report ─────────────────────────────────────────────────

  readonly summary = signal<LeaveSummary | null>(null);
  readonly summaryMonth = signal(toIsoMonth(new Date()));
  readonly loadingSummary = signal(false);

  loadSummary(): void {
    const [year, month] = this.summaryMonth().split('-').map(Number);
    if (!year || !month) return;

    this.loadingSummary.set(true);
    this.lms.getLeaveSummary(year, month).subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.loadingSummary.set(false);
      },
      error: () => this.loadingSummary.set(false),
    });
  }

  onSummaryMonthChange(value: string): void {
    this.summaryMonth.set(value);
    this.loadSummary();
  }

  // ── Rooms ────────────────────────────────────────────────────────────────

  readonly showRoomDialog = signal(false);
  readonly editingRoom = signal<Room | null>(null);
  readonly roomForm = signal<UpsertRoom>({
    name: '',
    branch: '',
    parallelCapacity: null,
    overflowCapacity: null,
    studentCapacity: null,
    isVirtual: false,
    isExternal: false,
    isActive: true,
  });

  openRoomDialog(room?: Room): void {
    this.editingRoom.set(room ?? null);
    this.roomForm.set({
      name: room?.name ?? '',
      branch: room?.branch ?? '',
      parallelCapacity: room?.parallelCapacity ?? null,
      overflowCapacity: room?.overflowCapacity ?? null,
      studentCapacity: room?.studentCapacity ?? null,
      isVirtual: room?.isVirtual ?? false,
      isExternal: room?.isExternal ?? false,
      isActive: room?.isActive ?? true,
      checkInRadiusMetres: room?.checkInRadiusMetres ?? null,
    });
    this.roomPlace.set(formatCoordinates(room?.latitude, room?.longitude));
    this.showRoomDialog.set(true);
  }

  /** The check-in point as typed or pasted from a map; empty for none. */
  readonly roomPlace = signal('');
  protected readonly defaultRadius = DEFAULT_RADIUS_METRES;

  /**
   * Mirrors the API rule so the problem is pointed at rather than returned:
   * overflow only means something above an ordinary limit.
   */
  readonly roomError = computed<string | null>(() => {
    const form = this.roomForm();
    if (!form.name.trim()) return 'A room needs a name.';
    if (this.roomPlace().trim() && !parseCoordinates(this.roomPlace())) {
      return 'The check-in location should read like “30.0380, 31.2120”.';
    }
    const radius = form.checkInRadiusMetres;
    if (radius != null && (radius < 25 || radius > 2000)) {
      return 'The check-in radius should be between 25 and 2000 metres.';
    }
    if (form.overflowCapacity == null) return null;
    if (form.parallelCapacity == null) {
      return 'A room with no ordinary limit cannot have an overflow limit.';
    }
    return form.overflowCapacity <= form.parallelCapacity
      ? 'The overflow limit has to be higher than the ordinary limit.'
      : null;
  });

  saveRoom(): void {
    if (this.roomError()) return;

    const form = this.roomForm();
    const point = parseCoordinates(this.roomPlace());
    const payload: UpsertRoom = {
      ...form,
      branch: form.branch?.trim() || null,
      latitude: point?.latitude ?? null,
      longitude: point?.longitude ?? null,
    };
    const existing = this.editingRoom();

    this.saving.set(true);
    const call = existing
      ? this.lms.updateRoom(existing.id, payload)
      : this.lms.createRoom(payload);

    call.subscribe({
      next: () => {
        this.showRoomDialog.set(false);
        this.saving.set(false);
        this.loadRooms();
        this.notify.showSuccess(existing ? 'Room updated.' : 'Room added.');
      },
      error: () => this.saving.set(false),
    });
  }

  /** How a room's limit reads in a list. */
  describeRoom(room: Room): string {
    if (room.isExternal) return 'Partner site — instructor only';
    if (room.isVirtual) return 'Online — no limit';
    if (room.parallelCapacity == null) return 'No limit';
    return room.overflowCapacity
      ? `${room.parallelCapacity} at once (${room.overflowCapacity} in urgent cases)`
      : `${room.parallelCapacity} at once`;
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  /** Local "HH:mm" for a session, which is how the grid reads times. */
  private clockOf(date: Date): string {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  /** Adopts the hours this instructor is already teaching as their declared week. */
  adoptBookedHours(): void {
    const windows: AvailabilityWindowInput[] = [];
    for (const [day, slots] of this.bookedByDay()) {
      if (!slots.length) continue;
      // One window spanning the day's teaching, rather than a window per group:
      // the gaps between sessions are exactly what sales wants to sell.
      windows.push({
        dayOfWeek: day,
        startTime: slots.reduce((min, s) => (s.start < min ? s.start : min), slots[0].start),
        endTime: slots.reduce((max, s) => (s.end > max ? s.end : max), slots[0].end),
        roomId: null,
      });
    }

    if (!windows.length) {
      this.notify.showError('This instructor has no sessions in the next four weeks.');
      return;
    }

    this.draft.set(windows.sort((a, b) => a.dayOfWeek - b.dayOfWeek));
    this.editing.set(true);
  }

  private minutesBetween(start: string, end: string): number {
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    return Math.max(0, eh * 60 + em - (sh * 60 + sm));
  }

  roomName(roomId: number | null | undefined): string {
    if (!roomId) return 'Any room';
    return this.rooms().find((r) => r.id === roomId)?.name ?? 'Any room';
  }

  /** "Mon 16:00–17:30", the shape a request reads best in. */
  describeWindow(w: { dayOfWeek: number | string; startTime: string; endTime: string }): string {
    const day = this.weekdays[toDayNumber(w.dayOfWeek)].slice(0, 3);
    return `${day} ${this.clockFormat.range(w.startTime, w.endTime)}`;
  }
}
