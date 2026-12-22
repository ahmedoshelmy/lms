import { describe, expect, it } from 'vitest';
import {
  bandLabel,
  canBeExcused,
  checkInLink,
  formatCoordinates,
  parseCoordinates,
  codeFromFragment,
  methodLabel,
  monthParam,
  startWindow,
} from './check-in.utils';
import { NOT_STARTED } from '../../testing/check-in-test-data';

describe('check-in utils', () => {
  it('opens Start fifteen minutes before and shuts it at the end', () => {
    const starts = '2026-12-26T14:00:00Z';
    const ends = '2026-12-26T15:30:00Z';
    expect(startWindow(starts, ends, new Date('2026-12-26T13:44:00Z'))).toBe('early');
    expect(startWindow(starts, ends, new Date('2026-12-26T13:45:00Z'))).toBe('open');
    expect(startWindow(starts, ends, new Date('2026-12-26T15:30:00Z'))).toBe('open');
    expect(startWindow(starts, ends, new Date('2026-12-26T15:31:00Z'))).toBe('closed');
  });

  it('says how a start was confirmed', () => {
    expect(methodLabel('Location', true)).toBe('confirmed by location');
    expect(methodLabel('AdminCode', true)).toBe('confirmed with the admin’s code');
    expect(methodLabel('Online', true)).toBe('online class');
    expect(methodLabel('Location', false)).toBe('not confirmed');
  });

  it('names the band', () => {
    expect(bandLabel('NotRecorded', 0)).toBe('Not started');
    expect(bandLabel('OnTime', 4)).toBe('On time');
    expect(bandLabel('VeryLate', 42)).toBe('42 min late');
  });

  it('excuses only a late start not yet excused', () => {
    expect(canBeExcused(null)).toBe(false);
    expect(canBeExcused({ ...NOT_STARTED, band: 'OnTime' })).toBe(false);
    expect(canBeExcused({ ...NOT_STARTED, band: 'Late' })).toBe(true);
    expect(canBeExcused({ ...NOT_STARTED, band: 'Late', excuseReason: 'Traffic' })).toBe(false);
  });

  it('puts the code in the fragment, which never reaches a server log', () => {
    expect(checkInLink('https://mv.inite.tech', '482913')).toBe(
      'https://mv.inite.tech/check-in#482913'
    );
    expect(codeFromFragment('482913')).toBe('482913');
    expect(codeFromFragment('482 913')).toBe('482913');
    expect(codeFromFragment('48291')).toBeNull();
    expect(codeFromFragment(null)).toBeNull();
  });

  it('sends the first of the month', () => {
    expect(monthParam(new Date(2026, 11, 23))).toBe('2026-12-01');
  });

  it('reads a point as copied from a map', () => {
    expect(parseCoordinates('30.03801, 31.21203')).toEqual({
      latitude: 30.03801,
      longitude: 31.21203,
    });
    expect(parseCoordinates(' 29.9727 30.944 ')).toEqual({ latitude: 29.9727, longitude: 30.944 });
    expect(parseCoordinates('Dokki')).toBeNull();
    expect(parseCoordinates('130, 31')).toBeNull();
    expect(formatCoordinates(30.038, 31.212)).toBe('30.038, 31.212');
    expect(formatCoordinates(null, null)).toBe('');
  });
});
