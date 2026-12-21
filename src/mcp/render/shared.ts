/** What the renderings of several tools share: seats, ratings, sections, dates. */
import type {
  CourseSummary,
  InstructorView,
  SectionBrief,
} from '../../api/serialize';
import type { DateSpan } from '../../api/calendar';
import type { Notice } from '../../api/notices';
import { plural } from '../../api/text';
import { isUncapped } from '../../utils/seats';
import { LOW_SEATS, SOLID_RATINGS } from '../../api/serialize';

/** Notices as the text reads them: their words, one line each. */
export const messages = (notices: Notice[]) => notices.map(n => n.message);

export function credits(c: CourseSummary): string {
  return c.credits.min === c.credits.max
    ? `${c.credits.max} cr`
    : `${c.credits.min}-${c.credits.max} cr`;
}

/** "2026-09-01" from the refresh timestamp. */
function asOf(dataAsOf: string | null): string {
  return dataAsOf ? dataAsOf.slice(0, 10) : 'an unknown date';
}

export const isLow = (available: number) =>
  available > 0 && available <= LOW_SEATS;

export interface SeatData {
  dataAsOf: string | null;
  dataAgeDays: number | null;
}

/**
 * Seat counts older than this are a stale copy (a deployed server
 * refreshes every 15 minutes): any count may have moved, not just low ones.
 */
const STALE_DAYS = 7;

/**
 * The once-per-response line on the seat counts: "Seat data last changed 48
 * days ago (2026-09-01)", with what that means for low or any counts. The
 * date is when WPI's data last changed, not when it was last read: the
 * refresh job keeps it while the feed is unchanged, so a quiet week looks
 * old without being stale.
 */
export function seatDataLine(data: SeatData, low: boolean): string {
  const date = asOf(data.dataAsOf);
  const days = data.dataAgeDays;
  const age =
    days === null
      ? `Seat data last changed ${date}`
      : days === 0
        ? `Seat data last changed under a day ago (${date})`
        : `Seat data last changed ${plural(days, 'day')} ago (${date})`;
  if (days !== null && days > STALE_DAYS) {
    return `${age}; the date stays while WPI's data is unchanged, but check live seats in Workday before registering.`;
  }
  return low
    ? `${age}; low counts (${LOW_SEATS} or fewer) may already be gone.`
    : `${age}.`;
}

export type Rating = NonNullable<InstructorView['rmp']>;

/** How many ratings an average rests on, flagged when that is few. */
function ratingCount(n: number): string {
  if (n === 1) return '(1 rating)';
  return n < SOLID_RATINGS ? `(${n}, few ratings)` : `(${n})`;
}

/**
 * "RMP 4.2, diff 2.5 (6)"; with `again`, the share who would take the
 * instructor again too: "RMP 4.2, diff 2.5, 80% again (6)".
 */
export function ratingText(r: Omit<Rating, 'url'>, again: boolean): string {
  const parts = [`RMP ${r.rating}`, `diff ${r.difficulty}`];
  if (again && r.wouldTakeAgain !== null) {
    parts.push(`${Math.round(r.wouldTakeAgain)}% again`);
  }
  return `${parts.join(', ')} ${ratingCount(r.numRatings)}`;
}

function instructor(i: InstructorView): string {
  return i.rmp ? `${i.name} ${ratingText(i.rmp, true)}` : i.name;
}

export function seats(s: {
  seats: number;
  seatsAvailable: number;
  overEnrolled?: number;
  waitlist: number;
}): string {
  if (isUncapped(s)) return 'no seat cap';
  // Workday lists some sections Open with a cap of 0 (CP 1001 A101):
  // "FULL 1/0" read as a real section filled.
  const open =
    s.seats === 0
      ? 'capacity 0 listed'
      : s.seatsAvailable > 0
        ? `${s.seatsAvailable}/${s.seats} open`
        : `FULL ${s.seats - s.seatsAvailable + (s.overEnrolled ?? 0)}/${s.seats}`;
  return s.waitlist > 0 ? `${open}, waitlist ${s.waitlist}` : open;
}

/**
 * The once-per-response note for "26/100 open, waitlist 1", which reads
 * as a contradiction but is what Workday reports.
 */
export const WAITLIST_NOTE =
  'A waitlist beside open seats is as Workday reports it: students on it may be waiting for a different section or time.';

/**
 * The once-per-response note for sections Workday lists with 999 seats:
 * varsity and club teams, music ensembles. "No seat cap" read as open to
 * anyone.
 */
export const MEMBERSHIP_NOTE =
  '"No seat cap" sections (varsity and club teams, ensembles) enroll by team or ensemble membership; the seat count is a placeholder, not open seats.';

export const waitlistBesideSeats = (s: {
  seatsAvailable: number;
  waitlist: number;
}) => s.seatsAvailable > 0 && s.waitlist > 0;

/** Status and mode only when they are not the common Open / In-Person. */
function exceptions(s: { status: string; deliveryMode: string }): string[] {
  const parts: string[] = [];
  if (s.status && s.status !== 'Open') parts.push(s.status);
  if (s.deliveryMode && s.deliveryMode !== 'In-Person')
    parts.push(s.deliveryMode);
  return parts;
}

/** "runs 2026-08-20 to 2026-11-06", for a section off its term's dates. */
export const runs = (dates: DateSpan | undefined) =>
  dates ? `runs ${dates.start} to ${dates.end}` : '';

export function briefLine(s: SectionBrief, withTerm: boolean): string {
  return [
    `${s.number} CRN ${s.crn}${withTerm ? ` ${s.term}` : ''}`,
    runs(s.dates),
    s.meets,
    s.location,
    s.instructors.map(instructor).join('; '),
    seats(s),
    ...exceptions(s),
  ]
    .filter(Boolean)
    .join(' | ');
}
