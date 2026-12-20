/**
 * Reading a calendar file (src/services/scheduling/icsImport.ts): time zones,
 * recurrence rules, malformed events, and the events the planner itself
 * exported.
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  IcsImportError,
  importIcsText,
  parseIcsOccurrences,
} from '../../src/services/scheduling/icsImport';
import { AcademicTerm, EventType } from '../../src/types/schedule';
import { ICSGenerator } from '../../src/utils/icsGenerator';
import { TermBoundsService } from '../../src/utils/termBounds';
import {
  M,
  T,
  W,
  R,
  F,
  TERMS,
  ics,
  vevent,
  NY_VTIMEZONE,
  hm,
  summarize,
  weekly,
  gym,
} from './icsFixtures';

describe('canonical Google-style fixture', () => {
  const text = readFileSync('tests/fixtures/ics/weekly-sample.ics', 'utf8');

  it('detects exactly the expected weekly events', () => {
    const result = importIcsText(text, TERMS);
    expect(
      result.candidates.map(c => ({
        title: c.title,
        days: c.days,
        terms: c.terms,
        start: c.startTime,
        end: c.endTime,
        location: c.location,
        coverage: c.coverage,
      })),
    ).toEqual([
      {
        title: 'Gym',
        days: [F],
        terms: [AcademicTerm.B],
        start: hm(7),
        end: hm(8),
        location: undefined,
        coverage: { B: { met: 8, possible: 8 } },
      },
      {
        title: 'Study Group',
        days: [T],
        terms: [AcademicTerm.A],
        start: hm(18),
        end: hm(19, 30),
        location: undefined,
        coverage: { A: { met: 4, possible: 7 } },
      },
      {
        title: 'Tutoring',
        days: [M, W],
        terms: [AcademicTerm.A],
        start: hm(15),
        end: hm(16),
        location: undefined,
        coverage: { A: { met: 7, possible: 7 } },
      },
      {
        title: 'Tutoring',
        days: [M],
        terms: [AcademicTerm.B],
        start: hm(15),
        end: hm(16),
        location: undefined,
        coverage: { B: { met: 8, possible: 8 } },
      },
      {
        title: 'Work Shift',
        days: [M, W],
        terms: [AcademicTerm.A, AcademicTerm.B],
        start: hm(9),
        end: hm(11),
        location: 'Gordon Library',
        coverage: { A: { met: 6, possible: 7 }, B: { met: 8, possible: 8 } },
      },
    ]);
    expect(result.skipped).toEqual({
      occasional: 3,
      weekend: 1,
      outsideTerms: 1,
      allDay: 1,
      cancelled: 1,
      overnight: 0,
      tooDense: 0,
      unreadable: 0,
      noLength: 0,
      plannerExport: 0,
    });
    expect(result.skippedTitles).toEqual({
      occasional: ['Career Fair', 'Club Meeting', 'Dentist'],
      weekend: ['Long Run'],
      outsideTerms: ['Summer Internship'],
      allDay: ['Thanksgiving Break'],
      cancelled: ['Old Lab'],
    });
    expect(result.span).toEqual({ first: '2026-06-01', last: '2026-12-11' });
  });

  it('gives each candidate a distinct key', () => {
    const keys = importIcsText(text, TERMS).candidates.map(c => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('time zones', () => {
  it('keeps a TZID=America/New_York event at the same wall time across DST', () => {
    const text = ics(
      NY_VTIMEZONE,
      vevent([
        'DTSTART;TZID=America/New_York:20261019T100000',
        'DTEND;TZID=America/New_York:20261019T110000',
        'RRULE:FREQ=WEEKLY;UNTIL=20261212T045959Z;BYDAY=MO',
        'SUMMARY:Lab',
      ]),
    );
    expect(summarize(text)).toEqual([
      {
        title: 'Lab',
        days: [M],
        terms: [AcademicTerm.B],
        start: 600,
        end: 660,
      },
    ]);
  });

  it('shifts a UTC-anchored weekly event by an hour after Nov 1', () => {
    const text = ics(
      vevent([
        'DTSTART:20261019T140000Z',
        'DTEND:20261019T150000Z',
        'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20261212T000000Z',
        'SUMMARY:Call',
      ]),
    );
    const parsed = parseIcsOccurrences(text, TERMS[1]);
    const byDate = new Map(parsed.occurrences.map(o => [o.date, o.startMin]));
    expect(byDate.get('2026-10-26')).toBe(10 * 60); // EDT
    expect(byDate.get('2026-11-02')).toBe(9 * 60); // EST
  });

  it('converts a UTC event to Eastern', () => {
    const text = ics(
      vevent([
        'DTSTART:20260824T130000Z',
        'DTEND:20260824T143000Z',
        'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
        'SUMMARY:Standup',
      ]),
    );
    expect(summarize(text)[0]).toMatchObject({ start: 9 * 60, end: 10.5 * 60 });
  });

  it('takes floating times as-is', () => {
    const text = ics(
      vevent([
        'DTSTART:20260824T090000',
        'DTEND:20260824T100000',
        'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
        'SUMMARY:Floating',
      ]),
    );
    expect(summarize(text)[0]).toMatchObject({ start: 9 * 60, end: 10 * 60 });
  });

  it('reads an IANA TZID without a VTIMEZONE (Chicago 09:00 is 10:00 Eastern)', () => {
    const text = ics(
      vevent([
        'DTSTART;TZID=America/Chicago:20260824T090000',
        'DTEND;TZID=America/Chicago:20260824T100000',
        'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
        'SUMMARY:Chicago Class',
      ]),
    );
    expect(summarize(text)[0]).toMatchObject({ start: 10 * 60, end: 11 * 60 });
  });

  it('maps a Windows TZID without a VTIMEZONE', () => {
    const text = ics(
      vevent([
        'DTSTART;TZID=Pacific Standard Time:20260824T090000',
        'DTEND;TZID=Pacific Standard Time:20260824T100000',
        'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
        'SUMMARY:West Coast',
      ]),
    );
    expect(summarize(text)[0]).toMatchObject({ start: 12 * 60 });
  });

  it('honors a custom target timezone', () => {
    const text = ics(
      vevent([
        'DTSTART:20260824T130000Z',
        'DTEND:20260824T140000Z',
        'SUMMARY:One off',
      ]),
    );
    const parsed = parseIcsOccurrences(text, TERMS[0], 'America/Chicago');
    expect(parsed.occurrences[0].startMin).toBe(8 * 60);
  });

  it('reads an Outlook-style file: Windows TZID + VTIMEZONE, folded lines, X- props', () => {
    const text = [
      'BEGIN:VCALENDAR',
      'METHOD:PUBLISH',
      'PRODID:Microsoft Exchange Server 2010',
      'VERSION:2.0',
      'X-WR-CALNAME:Calendar',
      'BEGIN:VTIMEZONE',
      'TZID:Eastern Standard Time',
      'BEGIN:STANDARD',
      'DTSTART:16010101T020000',
      'TZOFFSETFROM:-0400',
      'TZOFFSETTO:-0500',
      'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=1SU;BYMONTH=11',
      'END:STANDARD',
      'BEGIN:DAYLIGHT',
      'DTSTART:16010101T020000',
      'TZOFFSETFROM:-0500',
      'TZOFFSETTO:-0400',
      'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=2SU;BYMONTH=3',
      'END:DAYLIGHT',
      'END:VTIMEZONE',
      'BEGIN:VEVENT',
      'UID:040000008200E00074C5B7101A82E008',
      'SUMMARY:Organic Chemistry Lec',
      ' ture',
      'DTSTART;TZID=Eastern Standard Time:20260824T130000',
      'DTEND;TZID=Eastern Standard Time:20260824T135000',
      'RRULE:FREQ=WEEKLY;UNTIL=20261211T000000Z;INTERVAL=1;BYDAY=MO,WE,FR;WKST=SU',
      'LOCATION:Olin Hall 1',
      ' 12',
      'X-MICROSOFT-CDO-BUSYSTATUS:BUSY',
      'X-MICROSOFT-CDO-ALLDAYEVENT:FALSE',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n');
    const result = importIcsText(text, TERMS);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      title: 'Organic Chemistry Lecture',
      location: 'Olin Hall 112',
      days: [M, W, F],
      terms: [AcademicTerm.A, AcademicTerm.B],
      startTime: hm(13),
      endTime: hm(13, 50),
    });
  });
});

describe('edge cases', () => {
  it('counts a calendar entirely in 2024-25 as outside the terms', () => {
    const text = ics(
      vevent([
        'DTSTART;TZID=America/New_York:20240826T090000',
        'DTEND;TZID=America/New_York:20240826T100000',
        'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20241213T000000Z',
        'SUMMARY:Old class',
      ]),
    );
    const result = importIcsText(text, TERMS);
    expect(result.candidates).toEqual([]);
    expect(result.skipped.outsideTerms).toBe(1);
    expect(result.span).toEqual({ first: '2024-08-26', last: '2024-12-09' });
  });

  it('expands FREQ=DAILY from 2015 with no end, quickly', () => {
    const text = ics(
      vevent([
        'DTSTART;TZID=America/New_York:20150105T080000',
        'DTEND;TZID=America/New_York:20150105T083000',
        'RRULE:FREQ=DAILY',
        'SUMMARY:Meds',
      ]),
    );
    const started = Date.now();
    const result = importIcsText(text, TERMS);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(result.skipped.tooDense).toBe(0);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].days).toEqual([M, T, W, R, F]);
    expect(result.candidates[0].terms).toEqual([
      AcademicTerm.A,
      AcademicTerm.B,
      AcademicTerm.C,
      AcademicTerm.D,
    ]);
  });

  it('expands FREQ=DAILY from 1995 without calling it too dense', () => {
    const text = ics(
      vevent([
        'DTSTART:19950102T130000Z',
        'DTEND:19950102T133000Z',
        'RRULE:FREQ=DAILY',
        'SUMMARY:Walk',
      ]),
    );
    const started = Date.now();
    const result = importIcsText(text, TERMS);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(result.skipped.tooDense).toBe(0);
    expect(result.candidates.map(c => c.days)).toContainEqual([M, T, W, R, F]);
  });

  it('ignores a second copy of the same event instead of dropping both', () => {
    const copy = vevent([
      'DTSTART;TZID=America/New_York:20260824T090000',
      'DTEND;TZID=America/New_York:20260824T100000',
      'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
      'SUMMARY:Shift',
    ]);
    const result = importIcsText(ics(NY_VTIMEZONE, copy, copy), TERMS);
    expect(result.candidates.map(c => c.title)).toEqual(['Shift']);
  });

  it('keeps different events that reuse one UID', () => {
    const weekly = (title: string, day: string, date: string) =>
      vevent(
        [
          `DTSTART;TZID=America/New_York:${date}T090000`,
          `DTEND;TZID=America/New_York:${date}T100000`,
          `RRULE:FREQ=WEEKLY;BYDAY=${day};COUNT=7`,
          `SUMMARY:${title}`,
        ],
        'same@example.com',
      );
    const text = ics(
      NY_VTIMEZONE,
      weekly('Choir', 'MO', '20260824'),
      weekly('Gym', 'TU', '20260825'),
      weekly('Book club', 'WE', '20260826'),
    );
    const result = importIcsText(text, TERMS);
    expect(result.candidates.map(c => c.title)).toEqual([
      'Book club',
      'Choir',
      'Gym',
    ]);
  });

  it('reads every moved instance whose master is missing from the file', () => {
    const moved = (date: string) =>
      vevent(
        [
          `RECURRENCE-ID;TZID=America/New_York:${date}T090000`,
          `DTSTART;TZID=America/New_York:${date}T100000`,
          `DTEND;TZID=America/New_York:${date}T110000`,
          'SUMMARY:Office Hours',
        ],
        'series-1',
      );
    // Mondays of A term: 3 of 7 is enough.
    const text = ics(
      NY_VTIMEZONE,
      moved('20260824'),
      moved('20260831'),
      moved('20260914'),
    );
    const result = importIcsText(text, TERMS);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].coverage.A).toEqual({ met: 3, possible: 7 });
  });

  it('counts FREQ=MINUTELY as too dense and returns quickly', () => {
    const text = ics(
      vevent([
        'DTSTART;TZID=America/New_York:20260105T080000',
        'DTEND;TZID=America/New_York:20260105T080100',
        'RRULE:FREQ=MINUTELY',
        'SUMMARY:Spam',
      ]),
    );
    const started = Date.now();
    const result = importIcsText(text, TERMS);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(result.skipped.tooDense).toBe(1);
    expect(result.candidates).toEqual([]);
  });

  it('counts an overnight-only event as overnight', () => {
    const text = ics(
      vevent([
        'DTSTART;TZID=America/New_York:20260824T220000',
        'DTEND;TZID=America/New_York:20260825T020000',
        'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
        'SUMMARY:Night Shift',
      ]),
    );
    const result = importIcsText(text, TERMS);
    expect(result.skipped.overnight).toBe(1);
    expect(result.candidates).toEqual([]);
  });

  it('uses Untitled Event for an empty SUMMARY and synthesizes missing UIDs', () => {
    const text = ics(
      [
        'BEGIN:VEVENT',
        'DTSTART:20260824T090000',
        'DTEND:20260824T100000',
        'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
        'SUMMARY:   ',
        'END:VEVENT',
      ].join('\r\n'),
    );
    const parsed = parseIcsOccurrences(text, TERMS[0]);
    expect(parsed.occurrences[0].title).toBe('Untitled Event');
    expect(parsed.occurrences[0].uid).toMatch(/^no-uid-/);
  });

  it('reports a null span for a calendar with no events', () => {
    const result = importIcsText(ics(), TERMS);
    expect(result.span).toBeNull();
    expect(result.candidates).toEqual([]);
  });

  it('splits a candidate whose weekdays differ between terms', () => {
    const text = ics(
      vevent(
        [
          'DTSTART;TZID=America/New_York:20260824T100000',
          'DTEND;TZID=America/New_York:20260824T110000',
          'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261010T000000Z',
          'SUMMARY:Section',
        ],
        'a',
      ),
      vevent(
        [
          'DTSTART;TZID=America/New_York:20261019T100000',
          'DTEND;TZID=America/New_York:20261019T110000',
          'RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261212T000000Z',
          'SUMMARY:Section',
        ],
        'b',
      ),
    );
    expect(summarize(text)).toEqual([
      { title: 'Section', days: [M, W], terms: ['A'], start: 600, end: 660 },
      { title: 'Section', days: [T, R], terms: ['B'], start: 600, end: 660 },
    ]);
  });
});

describe('RDATE-only series', () => {
  it('counts DTSTART as the first meeting', () => {
    const text = ics(
      vevent(
        [
          'SUMMARY:Three Rdate Tuesdays',
          'DTSTART:20261020T160000Z',
          'DTEND:20261020T170000Z',
          'RDATE:20261027T160000Z,20261103T160000Z',
        ],
        'rdate',
      ),
    );
    const dates = parseIcsOccurrences(text, {
      start: new Date(2026, 9, 19),
      end: new Date(2026, 11, 11),
    }).occurrences.map(o => o.date);
    expect(dates).toEqual(['2026-10-20', '2026-10-27', '2026-11-03']);
  });
});

describe('invalid input', () => {
  it.each([
    ['garbage text', 'hello, this is not a calendar'],
    ['an empty string', ''],
    ['a vCard', 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Ada\r\nEND:VCARD\r\n'],
    ['a truncated calendar', 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\n'],
  ])('throws IcsImportError for %s', (_name, text) => {
    expect(() => importIcsText(text, TERMS)).toThrow(IcsImportError);
  });
});

describe('malformed events', () => {
  it.each(['FREQ=SOMETIMES', 'FREQ=WEEKLY;BYDAY=', 'FREQ=WEEKLY;BYDAY=XX'])(
    'keeps the good events when one has RRULE:%s',
    rule => {
      const text = ics(
        NY_VTIMEZONE,
        gym(),
        weekly(
          [
            'DTSTART;TZID=America/New_York:20260825T090000',
            'DTEND;TZID=America/New_York:20260825T100000',
            `RRULE:${rule}`,
            'SUMMARY:Broken',
          ],
          'bad',
        ),
      );
      const result = importIcsText(text, TERMS);
      expect(result.candidates.map(c => c.title)).toEqual(['Gym']);
      expect(result.skipped.unreadable).toBe(1);
      expect(result.skippedTitles.unreadable).toEqual(['Broken']);
    },
  );

  it('keeps folded lines and time zones in the per-event fallback', () => {
    const text = ics(
      NY_VTIMEZONE,
      weekly(
        [
          'DTSTART;TZID=America/New_York:20260824T090000',
          'DTEND;TZID=America/New_York:20260824T100000',
          'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
          'SUMMARY:Folded',
          ' Title',
        ],
        'ok',
      ),
      weekly(['DTSTART:20260824T090000', 'RRULE:FREQ=NOPE'], 'bad'),
    );
    const result = importIcsText(text, TERMS);
    expect(result.candidates.map(c => c.title)).toEqual(['FoldedTitle']);
    expect(result.skippedTitles.unreadable).toEqual(['Untitled Event']);
  });

  it('still throws when nothing can be read', () => {
    const text = ics(
      weekly(['DTSTART:20260824T090000', 'RRULE:FREQ=NOPE', 'SUMMARY:A'], 'a'),
    );
    expect(() => importIcsText(text, TERMS)).toThrow(IcsImportError);
  });
});

describe('end-of-day and length handling', () => {
  it('treats an end at midnight as 23:59 the same day', () => {
    const text = ics(
      weekly(
        [
          'DTSTART;TZID=America/New_York:20260824T220000',
          'DTEND;TZID=America/New_York:20260825T000000',
          'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
          'SUMMARY:Late Shift',
        ],
        'l',
      ),
    );
    const result = importIcsText(text, TERMS);
    expect(result.skipped.overnight).toBe(0);
    expect(result.candidates[0].startTime).toEqual(hm(22));
    expect(result.candidates[0].endTime).toEqual(hm(23, 59));
  });

  it('counts timed events with no length', () => {
    const text = ics(
      weekly(
        [
          'DTSTART;TZID=America/New_York:20260824T090000',
          'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
          'SUMMARY:Reminder',
        ],
        'n',
      ),
    );
    const result = importIcsText(text, TERMS);
    expect(result.skipped.noLength).toBe(1);
    expect(result.skippedTitles.noLength).toEqual(['Reminder']);
  });
});

describe('planner exports', () => {
  const rewritten = (description: string, uid = 'abc123@google.com') =>
    weekly(
      [
        'DTSTART;TZID=America/New_York:20260824T090000',
        'DTEND;TZID=America/New_York:20260824T100000',
        'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
        'SUMMARY:Lecture: CS-2102 OOD',
        description,
      ],
      uid,
    );

  it('skips wpi- UIDs but keeps local- ones', () => {
    const text = ics(
      gym([], 'wpi-CS2102-BL01-lecture-0-20260824@wpiplannerv2'),
      gym([], 'local-abc-A@wpiplannerv2'),
    );
    const result = importIcsText(text, TERMS);
    expect(result.skipped.plannerExport).toBe(1);
    expect(result.skippedTitles.plannerExport).toEqual(['Gym']);
    expect(result.candidates).toHaveLength(1);
  });

  it('skips a round-tripped event by its description note', () => {
    const result = importIcsText(
      ics(rewritten('DESCRIPTION:CRN: 1\\n\\nAdded by WPI Course Planner')),
      TERMS,
    );
    expect(result.skipped.plannerExport).toBe(1);
    expect(result.candidates).toEqual([]);
  });

  it('finds the note inside HTML', () => {
    const result = importIcsText(
      ics(
        rewritten(
          'DESCRIPTION:<p>CRN: 1</p><br><br>Added by WPI Course Planner<br>',
        ),
      ),
      TERMS,
    );
    expect(result.skipped.plannerExport).toBe(1);
  });

  it('skips an event by the X- property alone', () => {
    const result = importIcsText(
      ics(rewritten('X-WPIPLANNER-KIND:course')),
      TERMS,
    );
    expect(result.skipped.plannerExport).toBe(1);
  });

  it('does not skip a description that merely mentions the planner', () => {
    const result = importIcsText(
      ics(rewritten('DESCRIPTION:Added by WPI Course Planner? no')),
      TERMS,
    );
    expect(result.skipped.plannerExport).toBe(0);
    expect(result.candidates).toHaveLength(1);
  });

  it('round-trips: course skipped, recurring local event imported', async () => {
    const service = TermBoundsService.getInstance();
    if (!service.getTermDates('A', 2026)) {
      const bounds = (startDate: string, endDate: string) => ({
        startDate,
        endDate,
        offeringPeriod: '',
        sampleSize: 1,
      });
      const fetchStub = () =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              generated: '2026-09-01T00:00:00Z',
              years: {
                '2026': {
                  A: bounds('2026-08-20', '2026-10-09'),
                  B: bounds('2026-10-19', '2026-12-11'),
                  C: bounds('2027-01-13', '2027-03-05'),
                  D: bounds('2027-03-15', '2027-05-05'),
                },
              },
            }),
        });
      vi.stubGlobal('fetch', vi.fn(fetchStub));
      await service.loadTermBounds();
      vi.unstubAllGlobals();
    }
    const section = {
      crn: 1234,
      number: 'A01',
      computedTerm: 'A',
      periods: [
        {
          type: 'lecture',
          instructors: ['Prof'],
          startTime: { hours: 10, minutes: 0 },
          endTime: { hours: 10, minutes: 50 },
          location: 'SL 104',
          days: new Set([M, W]),
        },
      ],
    };
    const schedule = {
      id: 's',
      name: 'Test',
      year: 2026,
      selectedCourses: [
        {
          course: {
            number: '1101',
            name: 'Intro',
            description: '',
            departmentAbbr: 'CS',
            academicYear: 2026,
          },
          selected: { lecture: section },
          lockedSections: new Set(),
        },
      ],
      generatedSchedules: [],
      localEvents: [
        {
          id: 'ev',
          title: 'Practice',
          eventType: EventType.RECURRING,
          days: [T],
          terms: [AcademicTerm.A],
          startTime: hm(18),
          endTime: hm(19),
          visible: true,
          createdAt: 0,
          updatedAt: 0,
        },
      ],
    };
    for (const includeDescription of [true, false]) {
      const out = ICSGenerator.generateICS(schedule as never, {
        includeDescription,
      });
      expect(out.success).toBe(true);
      const result = importIcsText(out.data!, TERMS);
      expect(result.skipped.plannerExport).toBe(1);
      expect(result.candidates.map(c => c.title)).toEqual(['Practice']);
    }
  });
});

describe('excluded dates', () => {
  const series = (exdate: string, ...before: string[]) =>
    importIcsText(
      ics(
        ...before,
        vevent([
          'SUMMARY:Seminar',
          'DTSTART;TZID=America/New_York:20260824T090000',
          'DTEND;TZID=America/New_York:20260824T095000',
          'RRULE:FREQ=WEEKLY;COUNT=7',
          exdate,
        ]),
      ),
      TERMS,
    ).candidates[0].coverage.A?.met;

  it.each([
    ['in UTC', 'EXDATE:20260907T130000Z'],
    ['in the series zone', 'EXDATE;TZID=America/New_York:20260907T090000'],
    ['in a Windows zone', 'EXDATE;TZID=Eastern Standard Time:20260907T090000'],
  ])('leaves out one written %s', (_, exdate) => {
    expect(series(exdate)).toBe(6);
    expect(series(exdate, NY_VTIMEZONE)).toBe(6);
  });

  it('keeps the series when another time that day is excluded', () => {
    expect(series('EXDATE:20260907T150000Z')).toBe(7);
  });
});
