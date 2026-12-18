import { Component, input, computed, ChangeDetectionStrategy } from '@angular/core';
import { ScheduleSession } from '../../../../core/interfaces/ScheduleSession';
import { User } from '../../../../core/interfaces/User';
import { initials } from '../../../../core/utils/initials.utils';
import { DAY_MATRIX_HOURS, dayLabel, instructorsOnShow, sessionsOnDay } from '../day-matrix.utils';
import {
  InstructorAvailability,
  InstructorTimeOff,
} from '../../../../core/interfaces/Availability';
import { isDeclaredAvailable, isOnLeave } from '../../../../core/utils/availability.utils';
import { indexSessionsBySlot, slotKey } from '../../../../core/utils/session-slots.utils';

export type AvailabilityState = 'available' | 'booked' | 'leave' | 'off';

export interface SlotAvailability {
  state: AvailabilityState;
  session?: ScheduleSession;
}

@Component({
  selector: 'app-daily-availability-matrix',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [],
  template: `
    <div
      class="matrix-container overflow-x-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-sm"
    >
      <div
        class="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3"
      >
        <div>
          <h3 class="text-lg font-bold text-[var(--color-text-primary)]">
            Instructor availability matrix by day
          </h3>
          <p class="text-xs text-[var(--color-text-muted)]">
            Declared hours, leave and what is booked on {{ formattedDayLabel() }}
          </p>
        </div>

        <!-- Legend badges -->
        <div class="flex items-center gap-3 text-xs">
          <div class="flex items-center gap-1.5">
            <span class="h-3 w-3 rounded bg-[var(--color-success)]"></span>
            <span class="font-medium text-[var(--color-text-secondary)]">Available</span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="h-3 w-3 rounded bg-[var(--color-warning)]"></span>
            <span class="font-medium text-[var(--color-text-secondary)]">Booked</span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="h-3 w-3 rounded bg-[var(--color-warning-foreground)]"></span>
            <span class="font-medium text-[var(--color-text-secondary)]">On leave</span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="h-3 w-3 rounded bg-[var(--color-border)]"></span>
            <span class="font-medium text-[var(--color-text-muted)]">Not working</span>
          </div>
        </div>
      </div>

      <div class="min-w-[900px]">
        <table class="w-full border-collapse text-left text-xs">
          <thead>
            <tr class="bg-[var(--color-surface-secondary)] text-[var(--color-text-muted)]">
              <th
                class="sticky left-0 z-10 w-48 border-b border-r border-[var(--color-border)] bg-[var(--color-surface-secondary)] px-3 py-2.5 font-semibold"
              >
                Instructor
              </th>
              @for (slot of timeSlots; track slot.hour) {
                <th
                  class="border-b border-r border-[var(--color-border)] px-2 py-2.5 text-center font-semibold"
                >
                  {{ slot.label }}
                </th>
              }
            </tr>
          </thead>
          <tbody>
            @for (instructor of activeInstructors(); track instructor.id) {
              <tr
                class="border-b border-[var(--color-border)] hover:bg-[var(--color-surface-hover)] transition-colors"
              >
                <td
                  class="sticky left-0 z-10 border-r border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-3 font-medium text-[var(--color-text-primary)] shadow-sm"
                >
                  <div class="flex items-center gap-2">
                    <div
                      class="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-neutral-icon-bg)] font-semibold text-[var(--color-brand-text)] text-[10px]"
                    >
                      {{ getInitials(instructor.name) }}
                    </div>
                    <div class="truncate">
                      <div class="font-semibold text-xs leading-snug">{{ instructor.name }}</div>
                      <div
                        class="text-[10px] text-[var(--color-text-muted)] truncate max-w-[120px]"
                      >
                        {{ getAvailabilitySummary(instructor.id) }}
                      </div>
                    </div>
                  </div>
                </td>
                @for (slot of timeSlots; track slot.hour) {
                  @let avail = getSlotAvailability(instructor.id, slot.hour);
                  <td
                    class="h-14 border-r border-[var(--color-border)] p-1 text-center align-middle"
                  >
                    @if (avail.state === 'booked') {
                      <div
                        class="h-full rounded-md border border-[var(--color-warning)] bg-[var(--color-warning-background)] p-1 flex flex-col justify-center text-left"
                      >
                        <span
                          class="font-bold text-[10px] text-[var(--color-warning-foreground)] truncate"
                        >
                          {{ avail.session?.groupName || 'Booked' }}
                        </span>
                        <span class="text-[9px] text-[var(--color-text-muted)] truncate">
                          {{ avail.session?.topic || 'Session' }}
                        </span>
                      </div>
                    } @else if (avail.state === 'available') {
                      <div
                        class="h-full rounded-md border border-[var(--color-success)] bg-[var(--color-success-background)] flex items-center justify-center font-semibold text-[10px] text-[var(--color-success-foreground)]"
                      >
                        Available
                      </div>
                    } @else if (avail.state === 'leave') {
                      <div
                        class="h-full rounded-md border border-[var(--color-warning-foreground)] bg-[var(--color-warning-background)] flex items-center justify-center font-semibold text-[10px] text-[var(--color-warning-foreground)]"
                      >
                        On leave
                      </div>
                    } @else {
                      <div
                        class="h-full rounded-md bg-[var(--color-surface-secondary)] opacity-50 flex items-center justify-center text-[10px] text-[var(--color-text-muted)]"
                      >
                        Not working
                      </div>
                    }
                  </td>
                }
              </tr>
            } @empty {
              <tr>
                <td
                  [attr.colspan]="timeSlots.length + 1"
                  class="py-8 text-center text-sm text-[var(--color-text-muted)]"
                >
                  No instructor records found.
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
    `,
  ],
})
export class DailyAvailabilityMatrixComponent {
  sessions = input<ScheduleSession[]>([]);
  instructors = input<User[]>([]);
  selectedDate = input<Date>(new Date());

  /** What each instructor has actually declared, rather than an assumed 9-to-6. */
  availability = input<InstructorAvailability[]>([]);
  timeOff = input<InstructorTimeOff[]>([]);

  readonly timeSlots = DAY_MATRIX_HOURS;

  readonly formattedDayLabel = computed(() => dayLabel(this.selectedDate()));

  readonly daySessions = computed(() => sessionsOnDay(this.sessions(), this.selectedDate()));

  readonly activeInstructors = computed(() =>
    instructorsOnShow(this.instructors(), this.sessions())
  );

  /**
   * The hours each instructor is teaching that day, worked out once. Every hour
   * a class covers is booked -- the second hour of a 90-minute class used to
   * show as available -- and a cancelled class books nothing.
   */
  private readonly booked = computed(() =>
    indexSessionsBySlot(this.daySessions(), { skipCancelled: true })
  );

  getSlotAvailability(instructorId: number, hour: number): SlotAvailability {
    const entry = this.booked().get(slotKey(instructorId, new Date(this.selectedDate()), hour));
    if (entry) {
      return { state: 'booked', session: entry.session };
    }

    // A booked hour shows as booked whatever the declared week says — the
    // session is the fact. Everything else comes from what was declared.
    const date = this.selectedDate();
    if (isOnLeave(this.timeOff(), instructorId, date, hour)) {
      return { state: 'leave' };
    }

    return isDeclaredAvailable(this.availability(), instructorId, date, hour)
      ? { state: 'available' }
      : { state: 'off' };
  }

  getAvailabilitySummary(instructorId: number): string {
    let freeCount = 0;
    let bookedCount = 0;
    for (const slot of this.timeSlots) {
      const avail = this.getSlotAvailability(instructorId, slot.hour);
      if (avail.state === 'available') freeCount++;
      if (avail.state === 'booked') bookedCount++;
    }
    return `${freeCount} Free · ${bookedCount} Booked`;
  }

  getInitials(name: string): string {
    return initials(name, 'I');
  }
}
