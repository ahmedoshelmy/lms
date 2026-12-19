import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { GroupSummary } from '../../../core/interfaces/Group';
import { formerNamesText } from '../../../core/utils/group-names.utils';
import { NewStudentRow, StudentsCreated } from '../../../core/interfaces/User';
import { LmsService } from '../../../core/services/lms.service';
import { NotificationService } from '../../../core/services/notification.service';

/** One line of the form while it is being filled in. */
interface DraftRow {
  key: number;
  name: string;
  phone: string;
  email: string;
  groupId: number;
}

/**
 * Creating several children at once.
 *
 * A school takes in a class, not a child: the one-at-a-time form meant
 * reopening it, retyping the group and waiting for a reload per child. Each
 * row carries its own group, because an intake is often split across two.
 *
 * The same form serves the Students page and a group's own page; a group
 * passes its id in, and every new row starts there.
 */
@Component({
  selector: 'app-create-students',
  standalone: true,
  imports: [FormsModule, SelectModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './create-students.component.html',
  styleUrl: './create-students.component.scss',
})
export class CreateStudentsComponent implements OnInit {
  private readonly lms = inject(LmsService);
  private readonly notify = inject(NotificationService);

  /** The group every new row starts in. 0 means none. */
  defaultGroupId = input<number>(0);

  /** Shown instead of the group column when the form belongs to one group. */
  lockedGroupName = input<string | null>(null);

  created = output<StudentsCreated>();
  cancelled = output<void>();

  /** The most the server will take in one request. */
  readonly maxRows = 100;

  rows = signal<DraftRow[]>([]);
  saving = signal<boolean>(false);
  refusal = signal<string | null>(null);
  groups = signal<GroupSummary[]>([]);

  private nextKey = 1;

  groupOptions = computed(() => [
    { label: 'No group', value: 0, formerNamesText: '' },
    ...this.groups().map((g) => ({
      label: g.name,
      value: g.id,
      formerNamesText: formerNamesText(g.formerNames),
    })),
  ]);

  /** Rows with a name on them: the ones that will actually be created. */
  filled = computed(() => this.rows().filter((r) => r.name.trim().length > 0));

  canSave = computed(() => this.filled().length > 0 && !this.saving());

  // Not the constructor: the inputs are not set yet there, so every row would
  // start in no group even when the form was opened from inside one.
  ngOnInit(): void {
    this.reset();
  }

  /** Starts the form again: three empty rows, in the group it was opened for. */
  reset(): void {
    this.refusal.set(null);
    this.rows.set([this.blankRow(), this.blankRow(), this.blankRow()]);

    if (this.lockedGroupName()) return;

    // Names for the dropdown, not every group with its roll.
    this.lms.getGroupOptions().subscribe({
      next: (groups) => this.groups.set(groups ?? []),
      error: () => this.groups.set([]),
    });
  }

  addRow(): void {
    if (this.rows().length >= this.maxRows) {
      this.notify.showWarn(`${this.maxRows} at a time is the most.`);
      return;
    }
    this.rows.update((rows) => [...rows, this.blankRow()]);
  }

  removeRow(key: number): void {
    this.rows.update((rows) => (rows.length > 1 ? rows.filter((r) => r.key !== key) : rows));
  }

  patchRow(key: number, change: Partial<DraftRow>): void {
    this.rows.update((rows) => rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  }

  /** Puts one group on every row, for an intake that all goes the same way. */
  applyGroupToAll(groupId: number): void {
    this.rows.update((rows) => rows.map((r) => ({ ...r, groupId })));
  }

  save(): void {
    const rows = this.filled();
    if (rows.length === 0) return;

    const payload: NewStudentRow[] = rows.map((r) => ({
      name: r.name.trim(),
      email: r.email.trim() || undefined,
      phone: r.phone.trim() || undefined,
      groupId: r.groupId || undefined,
    }));

    this.saving.set(true);
    this.refusal.set(null);

    this.lms.createStudents(payload).subscribe({
      next: (result) => {
        this.saving.set(false);
        this.notify.showSuccess(
          result.created.length === 1
            ? '1 student created.'
            : `${result.created.length} students created.`
        );
        this.created.emit(result);
      },
      error: (err: { error?: { message?: string } }) => {
        this.saving.set(false);
        // The server names the rows to fix, and that belongs beside them
        // rather than in a toast that slides away while they are being read.
        this.refusal.set(err?.error?.message ?? null);
      },
    });
  }

  private blankRow(): DraftRow {
    return {
      key: this.nextKey++,
      name: '',
      phone: '',
      email: '',
      groupId: this.defaultGroupId(),
    };
  }
}
