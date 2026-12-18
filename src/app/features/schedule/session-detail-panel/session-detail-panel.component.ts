import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  input,
  output,
  computed,
  inject,
  effect,
  signal,
  untracked,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { RouterLink } from '@angular/router';
import { ScheduleSession, UpdateSessionPayload } from '../../../core/interfaces/ScheduleSession';
import { LmsService } from '../../../core/services/lms.service';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { Role, parseRole } from '../../../core/interfaces/Role';
import { User } from '../../../core/interfaces/User';
import { SessionStatus } from '../../../core/enums/SessionStatus';
import { ConfirmService } from '../../../core/services/confirm.service';
import { ClockFormatService } from '../../../core/services/clock-format.service';
import { CancelSessionDialogComponent } from '../../../shared/components/cancel-session-dialog/cancel-session-dialog.component';
import { CancelSessionPayload } from '../../../core/interfaces/History';
import {
  cancellationNote,
  isNewCancellation,
  isOnHold,
} from '../../../core/utils/cancellation.utils';
import { fromIsoDate, toIsoDate } from '../../../core/utils/date.utils';
import { isSameSchoolWeek } from '../../../core/utils/week.utils';
import { KEPT_AND_CANCELLED, deleteOutcome } from '../../../core/utils/session-delete.utils';

function sessionStatusToApiEnum(statusStr: string): number {
  const norm = (statusStr || '').toLowerCase();
  if (norm.includes('cancel')) return SessionStatus.Cancelled;
  if (norm.includes('completed')) return SessionStatus.Completed;
  return SessionStatus.Scheduled;
}

@Component({
  selector: 'app-session-detail-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    DialogModule,
    ButtonModule,
    SelectModule,
    CancelSessionDialogComponent,
  ],
  templateUrl: `./session-detail-panel.component.html`,
  styleUrl: './session-detail-panel.component.scss',
})
export class SessionDetailPanelComponent {
  /** Times read as 16:30 or 4:30 pm, whichever the reader chose. */
  protected readonly clock = inject(ClockFormatService);

  private lms = inject(LmsService);
  private auth = inject(AuthService);
  private notify = inject(NotificationService);
  private confirm = inject(ConfirmService);

  session = input<ScheduleSession | null>(null);
  closed = output<void>();
  sessionUpdated = output<ScheduleSession>();
  sessionDeleted = output<number>();

  instructors = signal<User[]>([]);
  editInstructorId = signal<number>(0);
  editStatus = signal<string>('');
  editStartTime = signal<string>('');
  editEndTime = signal<string>('');
  editDate = signal<string>('');
  saving = signal(false);

  /** Students can open this panel but not the attendance page it links to. */
  readonly canOpenAttendance = computed(() => this.auth.canAccess('attendance'));
  deleting = signal(false);

  showCancelDialog = signal<boolean>(false);
  showFutureWeekConfirmModal = signal<boolean>(false);
  showDeleteConfirmModal = signal<boolean>(false);

  /** True when the pending status is Cancelled */
  readonly isCancelled = computed(() => (this.editStatus() ?? '').toLowerCase().includes('cancel'));

  /**
   * True when the class is already cancelled, as against about to be.
   *
   * The two used to look the same in the status field -- a red "Cancel this
   * class" with a faint "Undo" beside it -- so the way back was the one thing
   * nobody could find.
   */
  readonly wasCancelled = computed(() =>
    ((this.session()?.status ?? '') as string).toLowerCase().includes('cancel')
  );

  /**
   * Why this class was called off, where it was. Read off the class rather
   * than off the edit form, so toggling the form does not put words in
   * anybody's mouth before they are saved.
   */
  readonly cancellation = computed(() => {
    const s = this.session();
    if (!s || !(s.status ?? '').toLowerCase().includes('cancel')) {
      return null;
    }

    return cancellationNote(s.cancellationCause, s.cancellationReason);
  });

  /**
   * Off only because the group is on hold, rather than called off on its own.
   * Putting a group on hold cancels everything it still has booked, so a term
   * of pauses otherwise reads as a term of cancellations.
   */
  readonly onHold = computed(() => {
    const s = this.session();
    return isOnHold(s?.status, s?.groupStatus);
  });

  /** Names the class in the cancellation dialog, so nobody cancels the wrong one. */
  readonly cancelLabel = computed(() => {
    const s = this.session();
    if (!s) return 'This class';
    const when = s.startsAt
      ? new Date(s.startsAt).toLocaleDateString('en-GB', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        })
      : '';
    return `${s.groupName ?? 'This class'} on ${when}`.trim();
  });

  readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));

  readonly statusBadgeClass = computed(() => {
    const normStatus = (this.session()?.status ?? '').toLowerCase();
    if (normStatus.includes('completed')) return 'status-completed-badge';
    if (normStatus.includes('cancel')) return 'status-cancelled-badge';
    return 'status-scheduled-badge';
  });

  readonly instructorInitials = computed(() => {
    const name = this.session()?.instructorName ?? 'U';
    return name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  });

  constructor() {
    // Whenever the session changes, sync edit fields and load instructors.
    // Only the session is tracked: this read the instructor list too, so the
    // list arriving -- or anything else it touched changing -- ran it again and
    // put back the fields somebody had already started to edit.
    effect(() => {
      const s = this.session();
      if (!s) return;
      untracked(() => this.syncEditFields(s));
    });
  }

  private syncEditFields(s: ScheduleSession): void {
    this.editInstructorId.set(s.instructorId ?? 0);
    this.editStatus.set(s.status ?? 'Scheduled');

    if (s.startsAt) {
      const d = new Date(s.startsAt);
      const dateStr = toIsoDate(d);
      const h = d.getHours().toString().padStart(2, '0');
      const m = d.getMinutes().toString().padStart(2, '0');
      this.editStartTime.set(`${h}:${m}`);
      this.editDate.set(dateStr);
    }

    if (s.endsAt) {
      const d = new Date(s.endsAt);
      const h = d.getHours().toString().padStart(2, '0');
      const m = d.getMinutes().toString().padStart(2, '0');
      this.editEndTime.set(`${h}:${m}`);
    } else if (s.startsAt) {
      const startMs = new Date(s.startsAt).getTime();
      const endMs = startMs + (s.durationMinutes || 60) * 60 * 1000;
      const d = new Date(endMs);
      const h = d.getHours().toString().padStart(2, '0');
      const m = d.getMinutes().toString().padStart(2, '0');
      this.editEndTime.set(`${h}:${m}`);
    }

    if (this.isAdmin() && this.instructors().length === 0) {
      this.loadInstructors();
    }
  }

  private loadInstructors(): void {
    this.lms.getInstructors().subscribe({
      next: (users) => {
        this.instructors.set(
          (users || []).filter(
            (u) => parseRole(u.role) === Role.Instructor || (u.role as any) === 'Instructor'
          )
        );
      },
      error: () => {
        // Silently ignore — edit still works without instructor list
      },
    });
  }

  toggleCancelStatus(): void {
    const originalStatus = this.session()?.status ?? 'Scheduled';
    if (this.isCancelled()) {
      // Restore to original non-cancelled status
      this.editStatus.set(
        originalStatus.toLowerCase().includes('cancel') ? 'Scheduled' : originalStatus
      );
    } else {
      this.editStatus.set('Cancelled');
    }
  }

  /**
   * Puts a cancelled class back on, for one that went ahead after all.
   *
   * Sends the status and nothing else: the class is going ahead as it stood.
   * Scheduled, not Completed -- taking the register is what completes a class,
   * and the server only does that for one that is Scheduled.
   */
  async restoreSession(): Promise<void> {
    const s = this.session();
    if (!s || !this.wasCancelled() || this.saving()) return;

    const confirmed = await this.confirm.ask({
      header: 'Put this class back on?',
      message:
        'It goes back to scheduled, the register opens, and everyone on it is told ' +
        'it is going ahead after all. If cancelling it also moved the rest of the ' +
        'course back a week, that stays moved.',
      acceptLabel: 'Put it back on',
      rejectLabel: 'Leave it cancelled',
    });
    if (!confirmed) return;

    this.saving.set(true);
    this.lms
      .updateSession(s.id, {
        topic: s.topic || '',
        instructorId: s.instructorId || 0,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        location: s.location || '',
        status: SessionStatus.Scheduled,
      })
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.notify.showSuccess('The class is back on. Everyone on it has been told.');
          this.editStatus.set('Scheduled');
          this.sessionUpdated.emit({ ...s, ...updated, status: 'Scheduled' });
        },
        error: () => this.saving.set(false),
      });
  }

  onVisibleChange(visible: boolean): void {
    if (!visible) this.closed.emit();
  }

  saveChanges(): void {
    const s = this.session();
    if (!s) return;

    // Calling a class off goes through the cancel dialog, which asks why.
    if (isNewCancellation(s.status, this.editStatus())) {
      this.showCancelDialog.set(true);
      return;
    }

    if (this.editDate() && s.startsAt) {
      const originalDate = new Date(s.startsAt);
      const newDate = fromIsoDate(this.editDate()) ?? new Date(this.editDate());

      if (!isSameSchoolWeek(originalDate, newDate) && newDate > originalDate) {
        // Moving to future week triggers cancellation & shift confirmation prompt
        this.showFutureWeekConfirmModal.set(true);
        return;
      }
    }

    this.executeSave();
  }

  confirmFutureWeekShift(): void {
    this.showFutureWeekConfirmModal.set(false);
    this.showCancelDialog.set(true);
  }

  executeSave(): void {
    const s = this.session();
    if (!s) return;
    if (isNewCancellation(s.status, this.editStatus())) {
      this.showCancelDialog.set(true);
      return;
    }
    this.saving.set(true);

    let computedStartsAt = s.startsAt;
    let computedEndsAt = s.endsAt;
    let computedDurationMinutes = s.durationMinutes;

    if (this.editDate() && this.editStartTime()) {
      const [sHours, sMins] = this.editStartTime().split(':').map(Number);
      const startDateObj = fromIsoDate(this.editDate()) ?? new Date(this.editDate());
      startDateObj.setHours(sHours || 0, sMins || 0, 0, 0);
      computedStartsAt = startDateObj.toISOString();

      if (this.editEndTime()) {
        const [eHours, eMins] = this.editEndTime().split(':').map(Number);
        const endDateObj = fromIsoDate(this.editDate()) ?? new Date(this.editDate());
        endDateObj.setHours(eHours || 0, eMins || 0, 0, 0);
        computedEndsAt = endDateObj.toISOString();

        const diffMinutes = Math.round(
          (endDateObj.getTime() - startDateObj.getTime()) / (60 * 1000)
        );
        if (diffMinutes > 0) {
          computedDurationMinutes = diffMinutes;
        }
      }
    }

    const numericStatus = sessionStatusToApiEnum(this.editStatus());

    const payload: UpdateSessionPayload = {
      topic: s.topic || '',
      instructorId: this.editInstructorId() || s.instructorId || 0,
      startsAt: computedStartsAt,
      endsAt: computedEndsAt,
      location: s.location || '',
      status: numericStatus,
    };

    this.lms.updateSession(s.id, payload).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.notify.showSuccess('Session updated successfully!');
        const newInstructor = this.instructors().find((i) => i.id === this.editInstructorId());
        const merged: ScheduleSession = {
          ...s,
          ...updated,
          instructorId: this.editInstructorId(),
          instructorName: newInstructor?.name ?? s.instructorName,
          status: this.editStatus(),
          startsAt: computedStartsAt,
          endsAt: computedEndsAt,
          durationMinutes: computedDurationMinutes,
        };
        this.sessionUpdated.emit(merged);
      },
      // A refused change is not shown as made. This used to emit the edit as if
      // it had saved and say "updated locally (server sync pending)"; nothing
      // ever synced, so the schedule showed a class where it was not. The form
      // stays open with what was typed; the interceptor has already said why.
      error: () => this.saving.set(false),
    });
  }

  /**
   * Cancelling asks why first. The dialog collects the cause and the words to
   * go with it; this only sends what it was given.
   */
  cancelSession(payload: CancelSessionPayload): void {
    const s = this.session();
    if (!s) return;
    this.saving.set(true);

    this.lms.cancelAndShiftSession(s.id, payload).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.showCancelDialog.set(false);
        this.notify.showSuccess(
          payload.shiftUpcomingSchedule
            ? 'Class cancelled, and the rest of the course moved back a week.'
            : 'Class cancelled.'
        );
        this.sessionUpdated.emit({ ...s, ...updated, status: 'Cancelled' });
      },
      error: () => this.saving.set(false),
    });
  }

  confirmDelete(): void {
    const s = this.session();
    if (!s) return;
    this.deleting.set(true);
    this.lms.deleteSession(s.id).subscribe({
      next: (res) => {
        this.deleting.set(false);
        this.showDeleteConfirmModal.set(false);
        // A class with a register is kept and called off instead. Taking it
        // off the timetable here would hide a class the server still holds.
        if (deleteOutcome(res) === 'cancelled') {
          this.notify.showWarn(KEPT_AND_CANCELLED);
          this.sessionUpdated.emit({ ...s, status: 'Cancelled' });
          this.closed.emit();
          return;
        }
        this.notify.showSuccess('Session deleted successfully.');
        this.sessionDeleted.emit(s.id);
        this.closed.emit();
      },
      // Refused (409) for a taught class with a register: the interceptor says
      // why, the class stays on the timetable, and asking again would not help.
      error: (err: unknown) => {
        this.deleting.set(false);
        if (err instanceof HttpErrorResponse && err.status === 409) {
          this.showDeleteConfirmModal.set(false);
        }
      },
    });
  }

  formatTime(isoString: string): string {
    if (!isoString) return '';
    return this.clock.time(isoString);
  }

  formatDate(isoString: string): string {
    if (!isoString) return '';
    return new Date(isoString).toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }
}
