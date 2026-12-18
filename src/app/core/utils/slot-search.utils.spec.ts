import { describe, expect, it } from 'vitest';
import { SlotSearch } from '../interfaces/Sales';
import { slotSearchQuery } from './slot-search.utils';

const sent = (search: SlotSearch): string => slotSearchQuery(search).toString();

/**
 * The sales desk sets a filter and expects the answer to respect it. Every
 * one of these is a filter that was once set on screen and never sent.
 */
describe('slotSearchQuery', () => {
  it('sends a named start time', () => {
    expect(slotSearchQuery({ startTime: '19:00' }).get('startTime')).toBe('19:00');
  });

  it('sends every filter that was set', () => {
    const query = sent({
      fromDate: '2026-10-04',
      weeks: 12,
      instructorId: 7,
      dayOfWeek: 1,
      roomId: 3,
      maxBlockedWeeks: 0,
      startTime: '19:00',
      allStartTimes: true,
    });

    expect(query).toBe(
      'fromDate=2026-10-04&weeks=12&instructorId=7&dayOfWeek=1&roomId=3' +
        '&maxBlockedWeeks=0&startTime=19:00&allStartTimes=true'
    );
  });

  it('sends each chosen day on its own', () => {
    expect(slotSearchQuery({ daysOfWeek: [6, 1] }).getAll('daysOfWeek')).toEqual(['6', '1']);
  });

  it('asks for no day in particular when none were chosen', () => {
    expect(sent({ daysOfWeek: [], fromDate: '2026-10-04' })).toBe('fromDate=2026-10-04');
  });

  it('keeps Sunday, which is nought', () => {
    expect(sent({ dayOfWeek: 0 })).toBe('dayOfWeek=0');
  });

  it('asks nothing when nothing was set', () => {
    expect(slotSearchQuery({}).keys()).toEqual([]);
  });

  it('leaves out the filters that were not set', () => {
    const query = sent({ fromDate: '2026-10-04', weeks: 12 });

    expect(query).not.toContain('startTime');
    expect(query).not.toContain('instructorId');
    expect(query).not.toContain('allStartTimes');
  });
});
