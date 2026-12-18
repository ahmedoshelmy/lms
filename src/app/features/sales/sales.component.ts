import { finalize } from 'rxjs';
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
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { Role, parseRole } from '../../core/interfaces/Role';
import { User } from '../../core/interfaces/User';
import { Topic } from '../../core/interfaces/Topic';
import { CourseLevel } from '../../core/interfaces/CourseLevel';
import { Room, WEEKDAYS, toDayNumber } from '../../core/interfaces/Availability';
import {
  AvailableSlot,
  CANDIDATE_STATUSES,
  CANDIDATE_STATUS_LABELS,
  Candidate,
  CandidateStatus,
  SlotHold,
} from '../../core/interfaces/Sales';
import { ClockFormatService } from '../../core/services/clock-format.service';
import { toIsoDate, todayIsoDate } from '../../core/utils/date.utils';
import { ConfirmService } from '../../core/services/confirm.service';
import { latestRequest } from '../../core/utils/latest-request';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

type Tab = 'find' | 'holds' | 'pipeline';

/**
 * Where sales works: find a free hour, hold it while it is being sold, put the
 * people you are talking to against it, and hand it to operations when it is
 * full.
 *
 * Operations sees the same page, because converting a filled hold into a
 * running group is their decision, not sales'.
 */
@Component({
  selector: 'app-sales',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [FormsModule, ProgressSpinnerModule, DialogModule, LoadErrorComponent],
  templateUrl: './sales.component.html',
  styleUrl: './sales.component.scss',
})
export class SalesComponent implements OnInit {
  private readonly lms = inject(LmsService);
  private readonly searchRequest = latestRequest();
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotificationService);
  private readonly confirm = inject(ConfirmService);

  readonly weekdays = WEEKDAYS;

  /**
   * The teaching week, Saturday first, as the timetable reads it. The value
   * is the weekday number the API speaks, where Sunday is nought.
   */
  readonly dayChips = [6, 0, 1, 2, 3, 4, 5].map((value) => ({
    value,
    short: WEEKDAYS[value].slice(0, 3),
    name: WEEKDAYS[value],
  }));
  /** Times read as 16:30 or 4:30 pm, whichever the reader chose. */
  protected readonly clockFormat = inject(ClockFormatService);

  readonly shortTime = this.clockFormat.clock;
  readonly toDayNumber = toDayNumber;
  readonly candidateStatuses = CANDIDATE_STATUSES;
  readonly statusLabels = CANDIDATE_STATUS_LABELS;

  readonly isAdmin = computed(() => this.auth.hasRole(Role.Admin));

  readonly tab = signal<Tab>('find');

  readonly instructors = signal<User[]>([]);
  readonly rooms = signal<Room[]>([]);
  readonly topics = signal<Topic[]>([]);
  readonly levels = signal<CourseLevel[]>([]);

  readonly slots = signal<AvailableSlot[]>([]);
  readonly holds = signal<SlotHold[]>([]);
  readonly candidates = signal<Candidate[]>([]);

  readonly searching = signal(false);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly searched = signal(false);

  /** The last search failed: said, rather than shown as "Nothing free". */
  readonly searchFailed = signal(false);

  // ── Search ───────────────────────────────────────────────────────────────
  readonly search = signal({
    topicId: 0,
    courseLevelId: 0,
    fromDate: todayIsoDate(),
    instructorId: 0,
    days: [] as number[],
    roomId: 0,
    startTime: '',
    perfectOnly: true,
    allStartTimes: false,
  });

  /**
   * Half-hour marks across the teaching day, for the customer who can only
   * make one of them. Blank means any time, which is the usual search.
   */
  readonly startTimes = Array.from({ length: (22 - 8) * 2 + 1 }, (_, i) => {
    const minutes = 8 * 60 + i * 30;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  });

  // ── Dialogs ──────────────────────────────────────────────────────────────
  readonly holdSlot = signal<AvailableSlot | null>(null);
  readonly showHoldDialog = signal(false);
  readonly holdForm = signal({
    topicId: 0,
    courseLevelId: 0,
    totalSessions: 12,
    holdForDays: 14,
    notes: '',
    allowOverflow: false,
    overflowReason: '',
  });

  /** Set when the API refuses a room that is full, so the dialog can offer the override. */
  readonly roomFullMessage = signal<string | null>(null);

  readonly showCandidateDialog = signal(false);
  readonly editingCandidate = signal<Candidate | null>(null);
  readonly candidateForm = signal({
    name: '',
    parentName: '',
    phone: '',
    email: '',
    source: '',
    notes: '',
    slotHoldId: null as number | null,
    status: 'New' as CandidateStatus,
  });

  readonly trialFor = signal<{ hold: SlotHold; candidate: Candidate } | null>(null);
  readonly showTrialDialog = signal(false);
  readonly trialDate = signal('');

  readonly convertingHold = signal<SlotHold | null>(null);
  readonly showConvertDialog = signal(false);
  readonly convertForm = signal({ groupName: '', courseLevelId: 0, note: '' });

  // ── Derived ──────────────────────────────────────────────────────────────

  /** Levels of the topic being searched for, since a hold is for one course. */
  readonly topicLevels = computed(() => {
    const topicId = this.search().topicId;
    return this.levels().filter((l) => !topicId || l.topicId === topicId);
  });

  readonly liveHolds = computed(() => this.holds().filter((h) => h.status === 'Held'));
  readonly closedHolds = computed(() => this.holds().filter((h) => h.status !== 'Held'));

  /** Live holds with somebody committed — what operations should be converting. */
  readonly readyToConvert = computed(() => this.liveHolds().filter((h) => h.committedCount > 0));

  /** Holds lapsing within the week, which is when sales needs to act. */
  readonly expiringSoon = computed(() => this.liveHolds().filter((h) => h.daysUntilExpiry <= 3));

  /** The pipeline as columns, so the board reads left to right. */
  readonly pipeline = computed(() =>
    this.candidateStatuses.map((status) => ({
      status,
      label: this.statusLabels[status],
      candidates: this.candidates().filter((c) => c.status === status),
    }))
  );

  readonly unattached = computed(() => this.candidates().filter((c) => !c.slotHoldId));

  ngOnInit(): void {
    this.mineOnly.set(!this.isAdmin());
    this.loadReference();
    this.loadHolds();
    this.loadCandidates();
  }

  // ── Loading ──────────────────────────────────────────────────────────────

  private loadReference(): void {
    this.lms.getInstructors().subscribe({
      next: (users) =>
        this.instructors.set((users || []).filter((u) => parseRole(u.role) === Role.Instructor)),
      error: () => this.instructors.set([]),
    });
    this.lms.getRooms().subscribe({
      next: (rooms) => this.rooms.set(rooms || []),
      error: () => this.rooms.set([]),
    });
    this.lms.getTopics().subscribe({
      next: (topics) => this.topics.set(topics || []),
      error: () => this.topics.set([]),
    });
    this.lms.getCourseLevels().subscribe({
      next: (levels) => this.levels.set(levels || []),
      error: () => this.levels.set([]),
    });
  }

  /**
   * Set when a list could not be loaded, so it says so instead of showing its
   * empty state ("Nothing held yet", "Nobody in the pipeline").
   */
  readonly holdsFailed = signal(false);
  readonly candidatesFailed = signal(false);

  /**
   * Show only this person's holds and candidates. On by default for Sales --
   * the pipeline carries families' phone numbers, and the Sales dashboard
   * already shows each salesperson their own -- off for Admin, who runs the
   * whole board. Either can switch it.
   */
  readonly mineOnly = signal(false);

  // Switching Mine/Everyone's, or an action's reload, starts a new request; an
  // older one answering last used to put everyone's list under "Mine".
  private readonly holdsRequest = latestRequest();
  private readonly candidatesRequest = latestRequest();

  toggleMineOnly(): void {
    this.mineOnly.update((v) => !v);
    this.loadHolds();
    this.loadCandidates();
  }

  loadHolds(): void {
    this.loading.set(true);
    this.holdsFailed.set(false);
    this.lms
      .getSlotHolds({ mineOnly: this.mineOnly() })
      .pipe(this.holdsRequest.latest())
      .subscribe({
        next: (holds) => {
          this.holds.set(holds || []);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.holdsFailed.set(true);
        },
      });
  }

  loadCandidates(): void {
    this.candidatesFailed.set(false);
    this.lms
      .getCandidates({ mineOnly: this.mineOnly() })
      .pipe(this.candidatesRequest.latest())
      .subscribe({
        next: (candidates) => this.candidates.set(candidates || []),
        error: () => {
          this.candidates.set([]);
          this.candidatesFailed.set(true);
        },
      });
  }

  // ── Finding a slot ───────────────────────────────────────────────────────

  runSearch(): void {
    const form = this.search();
    const level = this.levels().find((l) => l.id === form.courseLevelId);

    this.searching.set(true);
    this.searched.set(true);
    this.searchFailed.set(false);
    this.lms
      .findAvailableSlots({
        fromDate: form.fromDate,
        // Look ahead as far as the course runs, so a slot free for eight weeks
        // is not offered for a twelve week course.
        weeks: level?.sessionCount || 12,
        instructorId: form.instructorId || undefined,
        daysOfWeek: form.days.length ? form.days : undefined,
        roomId: form.roomId || undefined,
        maxBlockedWeeks: form.perfectOnly ? 0 : undefined,
        // A named start time answers "who is free at six" outright, so the
        // half-hour stepping it would otherwise need does not apply.
        startTime: form.startTime || undefined,
        allStartTimes: form.startTime ? false : form.allStartTimes,
      })
      .pipe(this.searchRequest.latest())
      .subscribe({
        next: (slots) => {
          this.slots.set(slots || []);
          this.searching.set(false);
        },
        // The last search's slots are not this search's answer: they go, and
        // the page says the search failed rather than "nothing free".
        error: () => {
          this.slots.set([]);
          this.searchFailed.set(true);
          this.searching.set(false);
        },
      });
  }

  /**
   * Adds or drops a day. Nothing picked is the usual search, so the days are
   * a narrowing rather than a thing that has to be set before asking.
   */
  toggleDay(value: number): void {
    const chosen = this.search().days;
    this.search.set({
      ...this.search(),
      days: chosen.includes(value)
        ? chosen.filter((day) => day !== value)
        : [...chosen, value].sort((a, b) => a - b),
    });
  }

  isDayOn(value: number): boolean {
    return this.search().days.includes(value);
  }

  clearDays(): void {
    this.search.set({ ...this.search(), days: [] });
  }

  clearSearch(): void {
    this.slots.set([]);
    this.searched.set(false);
  }

  // ── Holding ──────────────────────────────────────────────────────────────

  openHoldDialog(slot: AvailableSlot): void {
    const search = this.search();
    const level = this.levels().find((l) => l.id === search.courseLevelId);
    this.holdSlot.set(slot);
    // Seeded from the search, but editable here: searching without a course is
    // a fair question ("what is free at all?"), and holding one is not — so the
    // dialog has to be able to answer it rather than refusing.
    this.holdForm.set({
      topicId: search.topicId,
      courseLevelId: search.courseLevelId,
      totalSessions: level?.sessionCount || 12,
      holdForDays: 14,
      notes: '',
      allowOverflow: false,
      overflowReason: '',
    });
    this.roomFullMessage.set(null);
    this.showHoldDialog.set(true);
  }

  /** Levels of whichever course the hold dialog has chosen. */
  readonly holdLevels = computed(() => {
    const topicId = this.holdForm().topicId;
    return this.levels().filter((l) => !topicId || l.topicId === topicId);
  });

  setHoldTopic(topicId: number): void {
    this.holdForm.set({ ...this.holdForm(), topicId, courseLevelId: 0 });
  }

  /** Picking a level sets the course length, which is what the hold covers. */
  setHoldLevel(courseLevelId: number): void {
    const level = this.levels().find((l) => l.id === courseLevelId);
    this.holdForm.set({
      ...this.holdForm(),
      courseLevelId,
      totalSessions: level?.sessionCount || this.holdForm().totalSessions,
    });
  }

  submitHold(): void {
    const slot = this.holdSlot();
    const form = this.holdForm();
    if (!slot || !form.topicId) return;

    this.saving.set(true);
    this.lms
      .createSlotHold({
        instructorId: slot.instructorId,
        topicId: form.topicId,
        courseLevelId: form.courseLevelId || null,
        roomId: slot.roomId,
        proposedStartDate: slot.firstDate,
        totalSessions: form.totalSessions,
        schedules: [
          {
            dayOfWeek: toDayNumber(slot.dayOfWeek),
            startTime: slot.startTime,
            endTime: slot.endTime,
          },
        ],
        holdForDays: form.holdForDays,
        allowOverflow: form.allowOverflow,
        overflowReason: form.overflowReason.trim() || null,
        notes: form.notes.trim() || null,
      })
      .subscribe({
        next: () => {
          this.showHoldDialog.set(false);
          this.saving.set(false);
          this.loadHolds();
          // The hour is gone now, so the list it came from is out of date.
          this.runSearch();
          this.tab.set('holds');
          this.notify.showSuccess('Slot held. It is off the market until you release it.');
        },
        error: (err) => {
          this.saving.set(false);
          // A full room is a decision to make, not a dead end: the dialog stays
          // open and offers the override rather than closing on a toast.
          const message: string = err?.error?.message ?? '';
          if (err?.status === 409 && message.toLowerCase().includes('room')) {
            this.roomFullMessage.set(message);
          }
        },
      });
  }

  // ── One action at a time per item ────────────────────────────────────────

  /**
   * Items with a request in flight, as "hold:5" or "candidate:9". An extra
   * click on "Extend" used to add another fortnight per click; the buttons for
   * an item are disabled while its request runs.
   */
  private readonly busy = signal<ReadonlySet<string>>(new Set());

  isBusy(kind: 'hold' | 'candidate', id: number): boolean {
    return this.busy().has(`${kind}:${id}`);
  }

  /** Marks an item busy; returns false if it already was. */
  private claim(kind: 'hold' | 'candidate', id: number): boolean {
    const key = `${kind}:${id}`;
    if (this.busy().has(key)) return false;
    this.busy.update((set) => new Set(set).add(key));
    return true;
  }

  private release(kind: 'hold' | 'candidate', id: number): void {
    const key = `${kind}:${id}`;
    this.busy.update((set) => {
      const next = new Set(set);
      next.delete(key);
      return next;
    });
  }

  /** A hold as a write answered with it, in place of the old row. */
  private patchHold(updated: SlotHold | null | undefined): void {
    if (!updated) return;
    this.holds.update((list) => list.map((h) => (h.id === updated.id ? updated : h)));
  }

  /**
   * A candidate as a write answered with it: their row in the pipeline, and
   * their line inside whichever hold lists them.
   */
  private patchCandidate(updated: Candidate | null | undefined): void {
    if (!updated) return;
    this.candidates.update((list) =>
      list.some((c) => c.id === updated.id)
        ? list.map((c) => (c.id === updated.id ? updated : c))
        : [...list, updated]
    );
    this.holds.update((list) =>
      list.map((h) =>
        h.candidates?.some((c) => c.id === updated.id)
          ? { ...h, candidates: h.candidates.map((c) => (c.id === updated.id ? updated : c)) }
          : h
      )
    );
  }

  extendHold(hold: SlotHold): void {
    if (!this.claim('hold', hold.id)) return;
    this.lms
      .extendSlotHold(hold.id, 14)
      .pipe(finalize(() => this.release('hold', hold.id)))
      .subscribe({
        // The hold comes back as it now stands; nothing else changed.
        next: (updated) => {
          this.patchHold(updated);
          this.notify.showSuccess('Held for another fortnight.');
        },
      });
  }

  async releaseHold(hold: SlotHold): Promise<void> {
    // The app's own dialog rather than window.prompt(). Backing out is null,
    // and stops; it used to be read as "no reason given" and release anyway.
    const reason = await this.confirm.askText({
      header: 'Release this slot',
      message: 'The hour goes back on the market, and anyone on it returns to the pipeline.',
      acceptLabel: 'Release slot',
      danger: true,
      input: { label: 'Why? (optional)', placeholder: 'The family chose another time.' },
    });
    if (reason === null) return;
    if (!this.claim('hold', hold.id)) return;

    this.lms
      .releaseSlotHold(hold.id, reason || undefined)
      .pipe(finalize(() => this.release('hold', hold.id)))
      .subscribe({
        // The hold from its answer; the pipeline afresh, since everyone who
        // was on the hold has moved back into it.
        next: (updated) => {
          this.patchHold(updated);
          this.loadCandidates();
          this.notify.showSuccess('Slot released. Anyone on it is back in the pipeline.');
        },
      });
  }

  // ── Trials ───────────────────────────────────────────────────────────────

  openTrialDialog(hold: SlotHold, candidate: Candidate): void {
    this.trialFor.set({ hold, candidate });
    this.trialDate.set(this.nextSlotDate(hold));
    this.showTrialDialog.set(true);
  }

  /**
   * The next date the hold's pattern falls on. A trial has to sit in the hour
   * being sold, so the date is picked from the pattern rather than free-typed.
   */
  private nextSlotDate(hold: SlotHold): string {
    const days = hold.schedules.map((s) => toDayNumber(s.dayOfWeek));
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    for (let i = 1; i <= 28; i++) {
      date.setDate(date.getDate() + 1);
      if (days.includes(date.getDay())) {
        return toIsoDate(date);
      }
    }
    return hold.proposedStartDate;
  }

  /** The dates in the next month this hold actually runs on. */
  readonly trialDates = computed(() => {
    const pending = this.trialFor();
    if (!pending) return [];

    const days = pending.hold.schedules.map((s) => toDayNumber(s.dayOfWeek));
    const out: string[] = [];
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    for (let i = 1; i <= 42; i++) {
      date.setDate(date.getDate() + 1);
      if (days.includes(date.getDay())) {
        out.push(toIsoDate(date));
      }
    }
    return out;
  });

  submitTrial(): void {
    const pending = this.trialFor();
    const date = this.trialDate();
    if (!pending || !date) return;

    this.saving.set(true);
    this.lms.bookTrial(pending.hold.id, pending.candidate.id, date).subscribe({
      next: (trial) => {
        this.showTrialDialog.set(false);
        this.saving.set(false);
        this.loadHolds();
        this.loadCandidates();
        this.notify.showSuccess(
          `Trial booked for ${trial.candidateName} with ${trial.instructorName}.`
        );
      },
      error: () => this.saving.set(false),
    });
  }

  // ── Converting ───────────────────────────────────────────────────────────

  openConvertDialog(hold: SlotHold): void {
    this.convertingHold.set(hold);
    this.convertForm.set({
      groupName: '',
      courseLevelId: hold.courseLevelId ?? 0,
      note: '',
    });
    this.showConvertDialog.set(true);
  }

  submitConvert(): void {
    const hold = this.convertingHold();
    const form = this.convertForm();
    if (!hold) return;

    if (!hold.courseLevelId && !form.courseLevelId) {
      this.notify.showError('Choose a level — this slot was held before one was settled.');
      return;
    }

    this.saving.set(true);
    this.lms
      .convertSlotHold(hold.id, {
        groupName: form.groupName.trim() || null,
        courseLevelId: form.courseLevelId || null,
        note: form.note.trim() || null,
      })
      .subscribe({
        next: () => {
          this.showConvertDialog.set(false);
          this.saving.set(false);
          this.loadHolds();
          this.loadCandidates();
          this.notify.showSuccess('Group created. Everyone who committed is now a student.');
        },
        error: () => this.saving.set(false),
      });
  }

  // ── Trial outcome ────────────────────────────────────────────────────────

  /** Whether they turned up. The fact that decides whether the trial worked. */
  recordTrialOutcome(candidate: Candidate, attended: boolean): void {
    if (!this.claim('candidate', candidate.id)) return;
    this.lms
      .recordTrialOutcome(candidate.id, attended)
      .pipe(finalize(() => this.release('candidate', candidate.id)))
      .subscribe({
        next: (updated) => {
          this.patchCandidate(updated);
          this.notify.showSuccess(
            attended ? `${candidate.name} attended.` : `${candidate.name} did not turn up.`
          );
        },
      });
  }

  /** A trial that has happened but has no outcome recorded is the thing to chase. */
  readonly trialsAwaitingOutcome = computed(() => {
    const now = new Date();
    return this.candidates().filter(
      (c) => c.trialAttended === null && !!c.trialStartsAt && new Date(c.trialStartsAt) < now
    );
  });

  // ── Candidates ───────────────────────────────────────────────────────────

  openCandidateDialog(candidate?: Candidate, holdId?: number): void {
    this.editingCandidate.set(candidate ?? null);
    this.candidateForm.set({
      name: candidate?.name ?? '',
      parentName: candidate?.parentName ?? '',
      phone: candidate?.phone ?? '',
      email: candidate?.email ?? '',
      source: candidate?.source ?? '',
      notes: candidate?.notes ?? '',
      slotHoldId: candidate?.slotHoldId ?? holdId ?? null,
      status: candidate?.status ?? 'New',
    });
    this.showCandidateDialog.set(true);
  }

  submitCandidate(): void {
    const form = this.candidateForm();
    if (form.name.trim().length < 2) return;

    const payload = {
      name: form.name.trim(),
      parentName: form.parentName.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      source: form.source.trim() || null,
      notes: form.notes.trim() || null,
      slotHoldId: form.slotHoldId,
      status: form.status,
    };

    const existing = this.editingCandidate();
    const call = existing
      ? this.lms.updateCandidate(existing.id, payload)
      : this.lms.createCandidate(payload);

    this.saving.set(true);
    call.subscribe({
      next: () => {
        this.showCandidateDialog.set(false);
        this.saving.set(false);
        this.loadCandidates();
        this.loadHolds();
        this.notify.showSuccess(existing ? 'Candidate updated.' : 'Candidate added.');
      },
      error: () => this.saving.set(false),
    });
  }

  /** Moving someone along the pipeline is the commonest action, so it is one click. */
  setStatus(candidate: Candidate, status: CandidateStatus): void {
    if (!this.claim('candidate', candidate.id)) return;
    this.lms
      .updateCandidate(candidate.id, {
        name: candidate.name,
        parentName: candidate.parentName,
        phone: candidate.phone,
        email: candidate.email,
        source: candidate.source,
        notes: candidate.notes,
        slotHoldId: candidate.slotHoldId,
        status,
      })
      .pipe(finalize(() => this.release('candidate', candidate.id)))
      .subscribe({
        next: () => {
          this.loadCandidates();
          this.loadHolds();
        },
      });
  }

  async removeCandidate(candidate: Candidate): Promise<void> {
    const confirmed = await this.confirm.ask({
      header: 'Remove candidate',
      message: `Remove ${candidate.name || 'this candidate'} from the pipeline? Their details and notes go with them.`,
      acceptLabel: 'Remove candidate',
      danger: true,
    });
    if (!confirmed) return;
    if (!this.claim('candidate', candidate.id)) return;

    this.lms
      .deleteCandidate(candidate.id)
      .pipe(finalize(() => this.release('candidate', candidate.id)))
      .subscribe({
        next: () => {
          this.loadCandidates();
          this.loadHolds();
          this.notify.showSuccess('Candidate removed.');
        },
      });
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  describeSlot(slot: AvailableSlot | SlotHold['schedules'][number]): string {
    const day = this.weekdays[toDayNumber(slot.dayOfWeek)];
    return `${day} ${this.clockFormat.range(slot.startTime, slot.endTime)}`;
  }

  holdName(holdId: number | null): string {
    if (!holdId) return 'Not on a slot yet';
    const hold = this.holds().find((h) => h.id === holdId);
    if (!hold) return `Hold ${holdId}`;
    const when = hold.schedules[0] ? this.describeSlot(hold.schedules[0]) : '';
    return `${hold.courseLevelTitle ?? hold.topicName} · ${when}`;
  }

  /** Sessions this slot is free for, phrased as the reassurance sales needs. */
  coverage(slot: AvailableSlot): string {
    return slot.weeksFree === slot.weeksChecked
      ? `Free all ${slot.weeksChecked} weeks`
      : `${slot.weeksFree} of ${slot.weeksChecked} weeks`;
  }

  isPerfect(slot: AvailableSlot): boolean {
    return slot.weeksFree === slot.weeksChecked;
  }
}
