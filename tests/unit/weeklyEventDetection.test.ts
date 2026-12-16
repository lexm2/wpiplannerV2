/**
 * Finding the weekly events in a calendar (weeklyEventDetection.ts): the share
 * of a term an event must cover, how titles merge and sort, and what an
 * existing event already covers.
 */
import { describe, expect, it } from 'vitest';
import { importIcsText } from '../../src/services/scheduling/icsImport';
import {
  detectWeeklyEvents,
  courseCodeInTitle,
  remainingAfterExisting,
  type ParsedCalendar,
  type WeeklyEventCandidate,
} from '../../src/services/scheduling/weeklyEventDetection';
import {
  AcademicTerm,
  EventType,
  type LocalCalendarEvent,
} from '../../src/types/schedule';
import { DayOfWeek } from '../../src/types/types';
import {
  M,
  T,
  W,
  F,
  window,
  TERMS,
  ics,
  vevent,
  hm,
  summarize,
  weekly,
} from './icsFixtures';

describe('30% threshold', () => {
  // Term A Thursdays: Aug 20 .. Oct 8 = 8; Tuesdays Aug 25 .. Oct 6 = 7.
  const weeklyTue = (count: number) =>
    ics(
      vevent([
        'DTSTART;TZID=America/New_York:20260825T100000',
        'DTEND;TZID=America/New_York:20260825T110000',
        `RRULE:FREQ=WEEKLY;COUNT=${count};BYDAY=TU`,
        'SUMMARY:Seminar',
      ]),
    );

  it('2 of 7 weeks fails, 3 of 7 passes', () => {
    expect(summarize(weeklyTue(2))).toEqual([]);
    expect(summarize(weeklyTue(3))).toHaveLength(1);
  });

  const calendarOf = (
    occurrences: ParsedCalendar['occurrences'],
  ): ParsedCalendar => ({
    occurrences,
    span: null,
    dropped: {
      allDay: 0,
      overnight: 0,
      cancelled: 0,
      tooDense: 0,
      outsideWindow: 0,
      unreadable: 0,
      noLength: 0,
      plannerExport: 0,
    },
    droppedTitles: {},
  });

  it('3 of 10 passes exactly at the boundary, with no float error', () => {
    // A 10-Tuesday window: 2026-09-01 .. 2026-11-03 holds Sep 1,8,...,Nov 3.
    const ten = [window('A', '2026-09-01', '2026-11-03')];
    const dates = (n: number) => {
      const p = calendarOf([]);
      p.occurrences = ['09-01', '09-08', '09-15'].slice(0, n).map(d => ({
        uid: 'u',
        title: 'X',
        date: `2026-${d}`,
        day: T,
        startMin: 600,
        endMin: 660,
      }));
      return p;
    };
    expect(detectWeeklyEvents(dates(3), ten, 0.3).candidates).toHaveLength(1);
    expect(detectWeeklyEvents(dates(2), ten, 0.3).candidates).toHaveLength(0);
  });

  it('2 of 6 passes and 2 of 7 fails', () => {
    const occ = (date: string) => ({
      uid: 'u',
      title: 'X',
      date,
      day: T,
      startMin: 600,
      endMin: 660,
    });
    const calendar: ParsedCalendar = {
      occurrences: [occ('2026-09-01'), occ('2026-09-08')],
      span: null,
      dropped: {
        allDay: 0,
        overnight: 0,
        cancelled: 0,
        tooDense: 0,
        outsideWindow: 0,
        unreadable: 0,
        noLength: 0,
        plannerExport: 0,
      },
      droppedTitles: {},
    };
    const six = [window('A', '2026-09-01', '2026-10-06')]; // 6 Tuesdays
    const seven = [window('A', '2026-09-01', '2026-10-13')]; // 7 Tuesdays
    expect(detectWeeklyEvents(calendar, six).candidates).toHaveLength(1);
    expect(detectWeeklyEvents(calendar, seven).candidates).toHaveLength(0);
  });
});

describe('weekend, titles and ordering', () => {
  it('counts a Saturday+Monday series as weekend and still yields Monday', () => {
    const text = ics(
      weekly(
        [
          'DTSTART;TZID=America/New_York:20260822T090000',
          'DTEND;TZID=America/New_York:20260822T100000',
          'RRULE:FREQ=WEEKLY;BYDAY=SA,MO;UNTIL=20261009T000000Z',
          'SUMMARY:Practice',
        ],
        'p',
      ),
    );
    const result = importIcsText(text, TERMS);
    expect(result.skipped.weekend).toBe(1);
    expect(result.skipped.occasional).toBe(0);
    expect(result.skippedTitles.weekend).toEqual(['Practice']);
    expect(result.candidates.map(c => c.days)).toEqual([[M]]);
  });

  it('merges titles that differ only by dash, quotes, case or spacing', () => {
    const mk = (title: string, uid: string) =>
      weekly(
        [
          'DTSTART;TZID=America/New_York:20260824T090000',
          'DTEND;TZID=America/New_York:20260824T100000',
          'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
          `SUMMARY:${title}`,
        ],
        uid,
      );
    const result = importIcsText(
      ics(mk('Shift - Library', 'a'), mk('Shift –  library', 'b')),
      TERMS,
    );
    expect(result.candidates).toHaveLength(1);
  });

  it('sorts titles naturally', () => {
    const mk = (title: string, uid: string) =>
      weekly(
        [
          'DTSTART;TZID=America/New_York:20260824T090000',
          'DTEND;TZID=America/New_York:20260824T100000',
          'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
          `SUMMARY:${title}`,
        ],
        uid,
      );
    const result = importIcsText(
      ics(mk('thing 10', 'a'), mk('thing 2', 'b')),
      TERMS,
    );
    expect(result.candidates.map(c => c.title)).toEqual([
      'thing 2',
      'thing 10',
    ]);
  });
});

describe('remainingAfterExisting', () => {
  const cand = (
    title: string,
    days: DayOfWeek[],
    terms: AcademicTerm[],
    start = 9,
    end = 11,
  ): WeeklyEventCandidate => ({
    key: 'k',
    title,
    location: 'Here',
    days,
    terms,
    startTime: hm(start),
    endTime: hm(end),
    coverage: Object.fromEntries(terms.map(t => [t, { met: 5, possible: 7 }])),
  });
  const ev = (
    title: string,
    days: DayOfWeek[],
    terms: AcademicTerm[],
    start = 9,
    end = 11,
    eventType = EventType.RECURRING,
  ): LocalCalendarEvent => ({
    id: title,
    title,
    eventType,
    days,
    terms,
    startTime: hm(start),
    endTime: hm(end),
    visible: true,
    createdAt: 0,
    updatedAt: 0,
  });
  const A = AcademicTerm.A;
  const B = AcademicTerm.B;
  const C = AcademicTerm.C;
  const D = AcademicTerm.D;

  it('returns [] when fully covered by a hand-made event on more terms', () => {
    const gymC = cand('Gym', [M, W, F], [B, C], 7, 8);
    expect(
      remainingAfterExisting(gymC, [
        ev('gym', [M, W, F], [AcademicTerm.ALL], 7, 8),
      ]),
    ).toEqual([]);
  });

  it('keeps only the uncovered terms', () => {
    const out = remainingAfterExisting(cand('Work Shift', [M, W], [A, B]), [
      ev('Work Shift', [M, W], [B]),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      days: [M, W],
      terms: [A],
      location: 'Here',
    });
    expect(out[0].coverage).toEqual({ A: { met: 5, possible: 7 } });
    expect(out[0].key).not.toBe('k');
  });

  it('keeps only the uncovered days', () => {
    const out = remainingAfterExisting(cand('Work Shift', [M, W, F], [B]), [
      ev('Work Shift', [M, W], [A, B]),
    ]);
    expect(out.map(c => [c.days, c.terms])).toEqual([[[F], [B]]]);
  });

  it('groups terms with the same remaining days', () => {
    const out = remainingAfterExisting(
      cand('Work Shift', [M, W], [A, B, C, D]),
      [ev('Work Shift', [M, W], [A])],
    );
    expect(out.map(c => [c.days, c.terms])).toEqual([
      [
        [M, W],
        [B, C, D],
      ],
    ]);
  });

  it('expands F and S', () => {
    const out = remainingAfterExisting(cand('Work Shift', [M], [A, B, C, D]), [
      ev('Work Shift', [M], [AcademicTerm.F]),
    ]);
    expect(out.map(c => c.terms)).toEqual([[C, D]]);
    expect(
      remainingAfterExisting(cand('Work Shift', [M], [C, D]), [
        ev('Work Shift', [M], [AcademicTerm.S]),
      ]),
    ).toEqual([]);
  });

  it('ignores one-time events, other times and other titles', () => {
    const c = cand('Work Shift', [M], [A]);
    expect(
      remainingAfterExisting(c, [
        ev('Work Shift', [M], [A], 9, 11, EventType.ONE_TIME),
        ev('Work Shift', [M], [A], 9, 12),
        ev('Other', [M], [A]),
      ]),
    ).toEqual([c]);
  });
});

describe('courseCodeInTitle', () => {
  it.each([
    ['CS 2102 Lecture', 'CS2102'],
    ['Lecture: CS-2102 Object-Oriented Design', 'CS2102'],
    ['ma1022', 'MA1022'],
    ['ECE 2049X', 'ECE2049X'],
    ['ECE2049X lab', 'ECE2049X'],
  ])('reads %s', (title, code) => {
    expect(courseCodeInTitle(title)).toBe(code);
  });

  it.each([
    ['call 555-1234'],
    ['Gym'],
    ['Lecturer1234'],
    ['CS 21020'],
    ['ABCDE 1234'],
    ['CS 2102XY'],
  ])('finds nothing in %s', title => {
    expect(courseCodeInTitle(title)).toBeNull();
  });
});
