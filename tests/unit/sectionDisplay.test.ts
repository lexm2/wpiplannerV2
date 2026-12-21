import { describe, it, expect } from 'vitest';
import {
  distinctMeetings,
  instructorsOf,
  isAsyncPeriod,
} from '../../src/utils/sectionDisplay';
import { DayOfWeek, type Period, type Section } from '../../src/types/types';

const time = (hours: number, minutes = 0) => ({
  hours,
  minutes,
  displayTime: `${hours}:${minutes}`,
});
const period = (over: Partial<Period> = {}) =>
  ({
    days: new Set([DayOfWeek.MONDAY]),
    startTime: time(9),
    endTime: time(9, 50),
    location: 'Olin Hall 126',
    instructors: [],
    ...over,
  }) as unknown as Period;
const section = (...periods: Period[]) => ({ periods }) as unknown as Section;

describe('section display helpers', () => {
  it('lists an instructor of several periods once', () => {
    const ada = period({ instructors: ['Ada'] });
    const both = period({ instructors: ['Ada', 'Grace'] });
    expect(instructorsOf(section(ada, both))).toEqual(['Ada', 'Grace']);
  });

  it('collapses exact duplicate meetings but keeps different times', () => {
    const later = period({ startTime: time(13), endTime: time(13, 50) });
    expect(distinctMeetings(section(period(), period(), later))).toHaveLength(
      2,
    );
  });

  it('reads the flag or a 12:00-12:00 placeholder as async', () => {
    expect(isAsyncPeriod(period({ isAsync: true }))).toBe(true);
    const noon = { startTime: time(12), endTime: time(12) };
    expect(isAsyncPeriod(period(noon))).toBe(true);
    expect(isAsyncPeriod(period({ ...noon, endTime: time(12, 50) }))).toBe(
      false,
    );
  });
});
