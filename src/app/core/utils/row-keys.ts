/**
 * Keys for the rows of a list being edited, for `@for ... track`.
 *
 * Tracking such a list by `$index` ties each row's inputs to a position, so
 * removing or re-sorting a row leaves focus and half-typed values on the
 * wrong one. Tracking by the row object breaks the other way: a row replaced
 * by an edited copy is torn down at every keystroke. A key from here stays
 * with a row, and `carry` hands it on to the edited copy. Nothing is added to
 * the rows themselves, so they still go to the server as they are.
 */
export class RowKeys {
  private readonly keys = new WeakMap<object, number>();
  private next = 0;

  /** The row's key, given on first sight. */
  of(row: object): number {
    let key = this.keys.get(row);
    if (key === undefined) {
      key = ++this.next;
      this.keys.set(row, key);
    }
    return key;
  }

  /** The edited copy of a row, keeping the row's key. */
  carry<T extends object>(from: T, to: T): T {
    this.keys.set(to, this.of(from));
    return to;
  }
}
