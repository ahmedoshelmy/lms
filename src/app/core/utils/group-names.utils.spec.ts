import { describe, expect, it } from 'vitest';
import {
  formerNameMatch,
  formerNamesText,
  formerlyLabel,
  matchesGroupName,
} from './group-names.utils';
import { toGroupOptions } from '../interfaces/Group';

const renamed = { name: 'PB-040', formerNames: ['WD-090', 'WD-095'] };

describe('matchesGroupName', () => {
  it('matches the current name, whatever the case', () => {
    expect(matchesGroupName(renamed, 'pb-04')).toBe(true);
  });

  it('matches a name the group used to have', () => {
    expect(matchesGroupName(renamed, 'WD-095')).toBe(true);
    expect(matchesGroupName(renamed, ' wd-09 ')).toBe(true);
  });

  it('does not match a name it never had', () => {
    expect(matchesGroupName(renamed, 'PY-098')).toBe(false);
  });

  it('matches everything on an empty search', () => {
    expect(matchesGroupName(renamed, '  ')).toBe(true);
  });

  it('copes with a group sent without former names', () => {
    expect(matchesGroupName({ name: 'PY-098' }, 'PY')).toBe(true);
    expect(matchesGroupName({ name: 'PY-098', formerNames: null }, 'WD')).toBe(false);
  });
});

describe('formerNameMatch', () => {
  it('names the former name a search matched', () => {
    expect(formerNameMatch(renamed, 'wd-095')).toBe('WD-095');
  });

  it('prefers the newest former name when several match', () => {
    expect(formerNameMatch(renamed, 'WD')).toBe('WD-095');
  });

  it('is null when the current name matched, or nothing did', () => {
    expect(formerNameMatch(renamed, 'PB')).toBeNull();
    expect(formerNameMatch(renamed, 'PY')).toBeNull();
    expect(formerNameMatch(renamed, '')).toBeNull();
  });
});

describe('formerlyLabel', () => {
  it('lists the former names newest first', () => {
    expect(formerlyLabel(renamed.formerNames)).toBe('Formerly WD-095, WD-090');
  });

  it('takes the opening word it is given', () => {
    expect(formerlyLabel(['WD-095'], 'formerly')).toBe('formerly WD-095');
  });

  it('is empty for a group that never had another name', () => {
    expect(formerlyLabel([])).toBe('');
    expect(formerlyLabel(undefined)).toBe('');
  });
});

describe('formerNamesText', () => {
  it('joins the names for a dropdown filter', () => {
    expect(formerNamesText(renamed.formerNames)).toBe('WD-090 WD-095');
    expect(formerNamesText(undefined)).toBe('');
  });
});

describe('toGroupOptions', () => {
  it('carries the former names for a dropdown to search', () => {
    const [option] = toGroupOptions([
      { id: 9, name: 'PB-040', status: 'Running', formerNames: ['WD-090', 'WD-095'] },
    ]);

    expect(option.formerNamesText).toBe('WD-090 WD-095');
  });

  it('copes with an older backend that sends none', () => {
    const [option] = toGroupOptions([{ id: 10, name: 'PY-098', status: 'Running' }]);

    expect(option.formerNamesText).toBe('');
  });
});
