import { describe, expect, it } from 'vitest';
import { RowKeys } from './row-keys';

describe('RowKeys', () => {
  it('gives each row its own key, and the same one each time', () => {
    const keys = new RowKeys();
    const a = { day: 'Saturday' };
    const b = { day: 'Saturday' };

    expect(keys.of(a)).not.toBe(keys.of(b));
    expect(keys.of(a)).toBe(keys.of(a));
  });

  it('keeps the key on an edited copy', () => {
    const keys = new RowKeys();
    const row = { day: 'Saturday' };
    const key = keys.of(row);

    const edited = keys.carry(row, { ...row, day: 'Sunday' });

    expect(edited.day).toBe('Sunday');
    expect(keys.of(edited)).toBe(key);
  });

  it('adds nothing to the row', () => {
    const keys = new RowKeys();
    const row = { day: 'Saturday' };
    keys.of(row);

    expect(JSON.stringify(row)).toBe('{"day":"Saturday"}');
  });
});
