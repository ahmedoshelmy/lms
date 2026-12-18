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
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { LmsService } from '../../../core/services/lms.service';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { Role } from '../../../core/interfaces/Role';
import { User } from '../../../core/interfaces/User';
import { ConfirmService } from '../../../core/services/confirm.service';
import { ClockFormatService } from '../../../core/services/clock-format.service';
import { CancelSessionDialogComponent } from '../../../shared/components/cancel-session-dialog/cancel-session-dialog.component';
import { CancelSessionPayload } from '../../../core/interfaces/History';
import {
  cancellationNote,
  isNewCancellation,
  isOnHold,
} from '../../../core/utils/cancellation.utils';

import { KEPT_AND_CANCELLED, deleteOutcome } from '../../../core/utils/session-delete.utils';
import {
  RESTORE_QUESTION,
  buildSessionTimes,
  cancelLabel,
  cancelledMessage,
  movesToLaterWeek,
  restorePayload,
  sessionToForm,
  sessionUpdatePayload,
  toggledCancelStatus,
} from '../../../core/utils/session-form.utils';
import { isCancelledStatus } from '../../../core/utils/session-slots.utils';
import { initials } from '../../../core/utils/initials.utils';
import { displayDate } from '../../../core/utils/date.utils';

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

  /** True when the pending status is Cancelled */
  readonly isCancelled = computed(() => isCancelledStatus(this.editStatus()));

  /**
   * True when the class is already cancelled, as against about to be.
   *
   * The two used to look the same in the status field -- a red "Cancel this
   * class" with a faint "Undo" beside it -- so the way back was the one thing
   * nobody could find.
   */
  readonly wasCancelled = computed(() => isCancelledStatus(this.session()?.status));

  /**
   * Why this class was called off, where it was. Read off the class rather
   * than off the edit form, so toggling the form does not put words in
   * anybody's mouth before they are saved.
   */
  readonly cancellation = computed(() => {
    const s = this.session();
    if (!s || !isCancelledStatus(s.status)) {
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
  readonly cancelLabel = computed(() => cancelLabel(this.session()));

  readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));

  readonly statusBadgeClass = computed(() => {
    const normStatus = (this.session()?.status ?? '').toLowerCase();
    if (normStatus.includes('completed')) return 'status-completed-badge';
    if (isCancelledStatus(normStatus)) return 'status-cancelled-badge';
    return 'status-scheduled-badge';
  });

  readonly instructorInitials = computed(() => initials(this.session()?.instructorName ?? 'U'));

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
    const form = sessionToForm(s);
    this.editInstructorId.set(form.instructorId);
    this.editStatus.set(form.status);
    if (form.date !== undefined) this.editDate.set(form.date);
    if (form.startTime !== undefined) this.editStartTime.set(form.startTime);
    if (form.endTime !== undefined) this.editEndTime.set(form.endTime);

    if (this.isAdmin() && this.instructors().length === 0) {
      this.loadInstructors();
    }
  }

  private loadInstructors(): void {
    this.lms.getInstructors().subscribe({
      next: (users) => {
        // /instructors lists instructors only.
        this.instructors.set(users || []);
      },
      error: () => {
        // Silently ignore — edit still works without instructor list
      },
    });
  }

  toggleCancelStatus(): void {
    this.editStatus.set(toggledCancelStatus(this.editStatus(), this.session()?.status));
  }

  /**
   * Puts a cancelled class back on, for one that went ahead after all
   * (see restorePayload).
   */
  async restoreSession(): Promise<void> {
    const s = this.session();
    if (!s || !this.wasCancelled() || this.saving()) return;

    if (!(await this.confirm.ask(RESTORE_QUESTION))) return;

    this.saving.set(true);
    this.lms.updateSession(s.id, restorePayload(s)).subscribe({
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

    // Moving to a later week is a cancellation and a shift, so it asks first.
    if (movesToLaterWeek(s, this.editDate())) {
      this.showFutureWeekConfirmModal.set(true);
      return;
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

    const times = buildSessionTimes(s, this.editDate(), this.editStartTime(), this.editEndTime());
    const payload = sessionUpdatePayload(s, times, this.editInstructorId(), this.editStatus());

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
          ...times,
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
        this.notify.showSuccess(cancelledMessage(payload.shiftUpcomingSchedule));
        this.sessionUpdated.emit({ ...s, ...updated, status: 'Cancelled' });
      },
      error: () => this.saving.set(false),
    });
  }

  async askToDelete(): Promise<void> {
    const s = this.session();
    if (!s || this.deleting()) return;
    const confirmed = await this.confirm.ask({
      header: 'Delete Session',
      message:
        `Are you sure you want to delete session "${s.topic}"? Note: If this session already ` +
        'has recorded attendance, it will be safely cancelled instead of permanently deleted ' +
        'to preserve student records.',
      acceptLabel: 'Delete Session',
      rejectLabel: 'Cancel',
      danger: true,
    });
    if (confirmed) this.confirmDelete();
  }

  confirmDelete(): void {
    const s = this.session();
    if (!s) return;
    this.deleting.set(true);
    this.lms.deleteSession(s.id).subscribe({
      next: (res) => {
        this.deleting.set(false);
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
      // why, and the class stays on the timetable.
      error: () => this.deleting.set(false),
    });
  }

  formatTime(isoString: string): string {
    if (!isoString) return '';
    return this.clock.time(isoString);
  }

  formatDate(isoString: string): string {
    if (!isoString) return '';
    return displayDate(isoString, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }
}
