import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { User } from '../../../core/interfaces/User';

/**
 * Picking several children off the list of everybody on the books.
 *
 * One list serves a group and a class with no group: both are "who joins
 * this", and both want the same three things beside a name — the email that
 * tells two Omars apart, the group they are already in, and a tick.
 *
 * Whoever hosts it decides what the list is and who is already in; this only
 * searches it, keeps the ticks and hands back the ids.
 */
@Component({
  selector: 'app-student-picker',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './student-picker.component.html',
  styleUrl: './student-picker.component.scss',
})
export class StudentPickerComponent {
  /** Everybody who could be picked, before the ones already in are dropped. */
  students = input<User[]>([]);

  /** Who is already in, and so is not offered. */
  excludeIds = input<readonly number[]>([]);

  /** What the button says, with the count added to it. */
  confirmLabel = input<string>('Add');

  /** True while the request is in flight. */
  busy = input<boolean>(false);

  confirmed = output<number[]>();
  cancelled = output<void>();

  query = signal<string>('');
  picked = signal<ReadonlySet<number>>(new Set<number>());

  /** Those not already in, matching whatever has been typed. */
  readonly candidates = computed(() => {
    const already = new Set(this.excludeIds());
    const q = this.query().toLowerCase().trim();

    return this.students().filter((student) => {
      if (already.has(student.id)) return false;
      if (!q) return true;

      return (
        student.name.toLowerCase().includes(q) ||
        (student.email ?? '').toLowerCase().includes(q) ||
        (student.groups ?? []).some((g) => g.groupName.toLowerCase().includes(q))
      );
    });
  });

  readonly allShownPicked = computed(() => {
    const shown = this.candidates();
    const picked = this.picked();
    return shown.length > 0 && shown.every((s) => picked.has(s.id));
  });

  isPicked(id: number): boolean {
    return this.picked().has(id);
  }

  toggle(student: User): void {
    const picked = new Set(this.picked());
    if (!picked.delete(student.id)) picked.add(student.id);
    this.picked.set(picked);
  }

  /** Ticks everyone the search is showing, or unticks them all. */
  toggleAllShown(): void {
    const shown = this.candidates();
    const picked = new Set(this.picked());
    const allShown = this.allShownPicked();

    for (const student of shown) {
      if (allShown) picked.delete(student.id);
      else picked.add(student.id);
    }

    this.picked.set(picked);
  }

  /** The two letters shown where there is no picture. */
  initials(name: string): string {
    return name.slice(0, 2).toUpperCase();
  }

  confirm(): void {
    const ids = [...this.picked()];
    if (ids.length === 0 || this.busy()) return;
    this.confirmed.emit(ids);
  }

  /** Called by the host when the dialog opens again. */
  reset(): void {
    this.query.set('');
    this.picked.set(new Set<number>());
  }
}
