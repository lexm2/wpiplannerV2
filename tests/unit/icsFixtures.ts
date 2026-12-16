import { importIcsText } from '../../src/services/scheduling/icsImport';
import type { TermWindow } from '../../src/services/scheduling/weeklyEventDetection';
import { DayOfWeek } from '../../src/types/types';

export const M = DayOfWeek.MONDAY;
export const T = DayOfWeek.TUESDAY;
export const W = DayOfWeek.WEDNESDAY;
export const R = DayOfWeek.THURSDAY;
export const F = DayOfWeek.FRIDAY;

export function window(term: TermWindow['term'], start: string, end: string) {
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  return {
    term,
    start: new Date(sy, sm - 1, sd),
    end: new Date(ey, em - 1, ed),
  };
}

// 2026-27 windows, as public/term-bounds.json gives them.
export const TERMS: TermWindow[] = [
  window('A', '2026-08-20', '2026-10-09'),
  window('B', '2026-10-19', '2026-12-11'),
  window('C', '2027-01-13', '2027-03-05'),
  window('D', '2027-03-15', '2027-05-05'),
];

export function ics(...events: string[]): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//test//EN',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');
}

export function vevent(lines: string[], uid = 'e1'): string {
  return ['BEGIN:VEVENT', `UID:${uid}`, ...lines, 'END:VEVENT'].join('\r\n');
}

export const NY_VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:America/New_York',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0400',
  'DTSTART:19700308T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:-0400',
  'TZOFFSETTO:-0500',
  'DTSTART:19701101T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
].join('\r\n');

export const hm = (hours: number, minutes = 0) => ({ hours, minutes });

/** Candidate summary for compact assertions. */
export function summarize(text: string, terms = TERMS) {
  return importIcsText(text, terms).candidates.map(c => ({
    title: c.title,
    days: c.days,
    terms: c.terms,
    start: c.startTime.hours * 60 + c.startTime.minutes,
    end: c.endTime.hours * 60 + c.endTime.minutes,
  }));
}

export function weekly(lines: string[], uid: string): string {
  return vevent(lines, uid);
}

export function gym(extra: string[] = [], uid = 'g'): string {
  return weekly(
    [
      'DTSTART;TZID=America/New_York:20260824T090000',
      'DTEND;TZID=America/New_York:20260824T100000',
      'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=7',
      'SUMMARY:Gym',
      ...extra,
    ],
    uid,
  );
}
