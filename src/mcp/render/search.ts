/** search_courses as text. */
import type { CourseQueryResult, CourseRow } from '../../api/query';
import type { SeatTotals, SectionBrief } from '../../api/serialize';
import { yearLabel } from '../../api/calendar';
import { echo } from '../../api/errors';
import { one, plural } from '../../api/text';
import {
  messages,
  credits,
  isLow,
  seatDataLine,
  ratingText,
  seats,
  WAITLIST_NOTE,
  MEMBERSHIP_NOTE,
  waitlistBesideSeats,
  runs,
  briefLine,
} from './shared';

/** How many matching sections a search row lists before "+N more". */
const MAX_ROW_SECTIONS = 6;

function totalSeats(t: SeatTotals): string {
  if (t.uncapped > 0 && t.capacity === 0) return 'no seat cap';
  const capped = seats({
    seats: t.capacity,
    seatsAvailable: t.available,
    waitlist: t.waitlisted,
  });
  return t.uncapped > 0 ? `${capped} + ${t.uncapped} with no seat cap` : capped;
}

/** "101 open in 13 sections", plus any without a seat cap. */
function termTotalsText(t: {
  openSeats: number;
  sections: number;
  uncapped: number;
}): string {
  const parts: string[] = [];
  if (t.sections > 0 || t.uncapped === 0) {
    parts.push(`${t.openSeats} open in ${plural(t.sections, 'section')}`);
  }
  if (t.uncapped > 0) {
    parts.push(
      parts.length
        ? `${t.uncapped} with no seat cap`
        : `${plural(t.uncapped, 'section')} with no seat cap`,
    );
  }
  return parts.join(' + ');
}

/** One total, or per term when the course spans several: "C FULL 90/90 · D 2/66 open". */
function rowSeats(c: CourseRow): string {
  if (c.seatsByTerm.length <= 1) return totalSeats(c.seats);
  return c.seatsByTerm.map(t => `${t.term} ${totalSeats(t)}`).join(' · ');
}

/** Why a weaker match is listed; strong ones need no note. */
function matchNote(
  c: CourseRow,
  search: CourseQueryResult['search'],
): string | null {
  if (!search) return null;
  switch (c.match) {
    case 'mentions':
      return `mentions ${echo(search.query)}`;
    case 'sectionTitle':
      return 'matched a section title';
    case 'section':
      return 'matched an instructor or room';
    case 'description':
      return search.onlyMentions ? null : 'in description only';
    case 'scattered':
      return search.onlyMentions ? null : 'words apart in description';
    default:
      return null;
  }
}

function rowLine(
  c: CourseRow,
  index: number,
  showYear: boolean,
  search: CourseQueryResult['search'],
  easiest: boolean,
): string {
  const note = matchNote(c, search);
  const parts = [
    `${index}. ${c.code} ${c.name}`,
    ...(note ? [`(${note})`] : []),
    credits(c),
    c.terms.length
      ? `${c.terms.join(',')}${c.earlyEntry ? ' (tentative)' : ''}`
      : 'no sections',
    c.earlyEntry && c.year !== null
      ? `${yearLabel(c.year)} early entry: not published, cannot be scheduled yet`
      : rowSeats(c),
  ];
  if (c.effectiveCategory) {
    parts.push(
      `Cat. ${'I'.repeat(c.effectiveCategory)}${c.effectiveCategory !== c.category ? ' (alternating years)' : ''}`,
    );
  }
  if (c.topInstructor) {
    const t = c.topInstructor;
    parts.push(
      `${easiest ? 'easiest rated' : 'top'} ${t.name} ${ratingText(t, false)}`,
    );
  }
  if (c.degreeAttributes.length) parts.push(c.degreeAttributes.join(', '));
  if (c.crossListedWith.length)
    parts.push(`also listed as ${c.crossListedWith.join(', ')}`);
  if (c.isGraduate) parts.push('graduate');
  if (showYear && c.year !== null) parts.push(yearLabel(c.year));
  return parts.join(' | ');
}

type Companion = NonNullable<CourseRow['companions']>[number];

/** Examples a long companion list shows before the count. */
const COMPANION_EXAMPLES = 2;

const companionText = (s: Companion) =>
  `${s.number} CRN ${s.crn}${s.dates ? ` (${runs(s.dates)})` : ''} ${s.meets} (${seats(s)})`;

/** "+ discussion CD01 CRN 1 W 10:00-10:50 (15/60 open)", or a count and examples. */
function companionLine(
  kind: Companion['kind'],
  members: Companion[],
  pairing: string,
): string {
  const noun = kind === 'lab' ? 'lab' : 'discussion';
  if (members.length <= COMPANION_EXAMPLES) {
    return `     + ${one(members.length, noun, `${noun}s`)}${pairing} ${members.map(companionText).join('; ')}`;
  }
  const examples = [
    ...members.filter(m => m.seatsAvailable > 0),
    ...members.filter(m => m.seatsAvailable <= 0),
  ].slice(0, COMPANION_EXAMPLES);
  return `     + ${members.length} ${noun}s${pairing}, e.g. ${examples.map(companionText).join('; ')}`;
}

/**
 * The lines under one lecture of a search row: each kind of lab and
 * discussion on one line. Those of this lecture alone come under it;
 * those several lectures share come once, under the last lecture of the
 * term shown, as "any C lecture" when they go with all of them. A long
 * list is a count with a couple of examples, open ones first.
 */
function companionLines(
  row: CourseRow,
  lecture: SectionBrief,
  shown: SectionBrief[],
): string[] {
  const lines: string[] = [];
  const ofTerm = (row.sections ?? []).filter(l => l.term === lecture.term);
  const lastOfTerm = shown.filter(l => l.term === lecture.term).at(-1);
  for (const kind of ['discussion', 'lab'] as const) {
    const companions = (row.companions ?? []).filter(
      c => c.kind === kind && c.term === lecture.term,
    );
    const own = companions.filter(
      c => c.pairsWith.length === 1 && c.pairsWith[0] === lecture.crn,
    );
    if (own.length) lines.push(companionLine(kind, own, ''));
    const shared = companions.filter(c => c.pairsWith.length > 1);
    if (!shared.length || lastOfTerm?.crn !== lecture.crn) continue;
    const any = shared.every(c =>
      ofTerm.every(l => c.pairsWith.includes(l.crn)),
    );
    lines.push(
      companionLine(
        kind,
        shared,
        any
          ? ` (any ${lecture.term} lecture)`
          : ` (each with some ${lecture.term} lectures; get_course "${row.code}" says which)`,
      ),
    );
  }
  return lines;
}

/** "BME 4023 ran only in A term (ended); includeEndedTerms: true shows it." */
function leftOutLine(l: CourseQueryResult['leftOut'][number]): string {
  const terms = `${l.terms.join(', ')} ${one(l.terms.length, 'term', 'terms')}`;
  const codes = l.codes.join(', ');
  return l.reason === 'endedTerms'
    ? `${codes} ran only in ${terms}, which ${one(l.terms.length, 'has', 'have')} ended; includeEndedTerms: true shows ${one(l.codes.length, 'it', 'them')}.`
    : `${codes} ${one(l.codes.length, 'has', 'have')} only an interest list so far (${terms}: a placeholder to join before sections open); includeInterestLists: true shows ${one(l.codes.length, 'it', 'them')}.`;
}

/** Which filter emptied a search, and what leaving it out would find. */
function relaxationLines(
  relaxations: CourseQueryResult['relaxations'],
  unrestrictive: string[],
): string[] {
  const allowAll = unrestrictive.length
    ? [
        `${unrestrictive.map(f => `filters.${f}`).join(', ')} ${one(unrestrictive.length, 'lets', 'let')} every course through as given, so ${one(unrestrictive.length, 'it is', 'they are')} not to blame.`,
      ]
    : [];
  if (!relaxations.length) return allowAll;
  const helps = relaxations.filter(r => r.total > 0);
  const stuck = relaxations.filter(r => r.total === 0).map(r => r.filter);
  const lines: string[] = [];
  const first = helps[0];
  if (first?.restores.length) {
    lines.push(
      `Most restrictive: filters.${first.filter}; without it, ${first.restores.join(', ')} ${one(first.restores.length, 'is', 'are')} back.`,
    );
  }
  if (helps.length) {
    lines.push(
      `${first.restores.length ? '' : `Most restrictive: filters.${first.filter}. `}Leaving out one filter at a time: ${helps
        .map(
          r =>
            `without ${r.filter}, ${plural(r.total, 'course')}${r.terms.length ? ` (in ${r.terms.join(', ')})` : ''}`,
        )
        .join('; ')}.`,
    );
  } else {
    lines.push(
      'No single filter is to blame: leaving out any one of them still finds nothing; loosen two or more.',
    );
  }
  if (helps.length && stuck.length) {
    lines.push(`Leaving out ${stuck.join(' or ')} alone still finds nothing.`);
  }
  return [...lines, ...allowAll];
}

export function renderSearch(result: CourseQueryResult): string {
  const lines: string[] = [];
  const where = result.year === 'all' ? 'all years' : yearLabel(result.year);
  if (result.total === 0) {
    const leftOut = result.leftOut.map(leftOutLine);
    lines.push(
      ...(leftOut.length ? leftOut : [`No matching courses in ${where}.`]),
    );
    lines.push(...relaxationLines(result.relaxations, result.unrestrictive));
  } else {
    const last = Math.min(result.offset + result.limit, result.total);
    const range =
      result.offset >= result.total
        ? 'none on this page'
        : `${result.offset + 1}-${last}`;
    lines.push(
      `Courses ${range} of ${result.total} in ${where}; seats count only the sections that matched.`,
      ...result.leftOut.map(leftOutLine),
    );
  }
  lines.push(...messages(result.notices));
  if (result.search?.onlyMentions) {
    lines.push(
      'No course is mainly about this; these only mention the words in their descriptions:',
    );
  }
  if (result.courses.some(c => c.sections)) {
    lines.push(
      'Sections: number, CRN, term | meetings | room | instructor | seats; status and mode shown only when not Open / In-Person. "+" lines are the labs and discussions that also passed the filters: take one of each kind with the lecture.',
    );
  }

  result.courses.forEach((c, i) => {
    lines.push(
      rowLine(
        c,
        result.offset + i + 1,
        result.year === 'all',
        result.search,
        result.sort === 'difficulty',
      ),
    );
    if (!c.sections) return;
    const shown = c.sections.slice(0, MAX_ROW_SECTIONS);
    for (const s of shown) {
      lines.push(`   ${briefLine(s, true)}`);
      lines.push(...companionLines(c, s, shown));
    }
    const more = c.sections.length - MAX_ROW_SECTIONS;
    if (more > 0) {
      lines.push(`   +${more} more (get_course "${c.code}")`);
    }
  });

  if (result.offset + result.limit < result.total) {
    lines.push(
      `More: offset ${result.offset + result.limit} for the next page.`,
    );
  }
  if (result.total > 0) {
    const { totals } = result;
    // Seats of different terms cannot be taken together, so never one sum.
    const seatsText =
      totals.byTerm.length >= 2
        ? totals.byTerm.map(t => `${t.term}: ${termTotalsText(t)}`).join(' · ')
        : termTotalsText(totals);
    const which =
      totals.seatsYear === null
        ? ''
        : `; seats in ${yearLabel(totals.seatsYear)} only, the year that can be scheduled`;
    lines.push(
      `All ${plural(totals.courses, 'matching course')}, every page${which}: ${seatsText} (cross-listed sections counted once).`,
    );
  }
  const low = result.courses.some(c =>
    c.sections
      ? c.sections.some(s => isLow(s.seatsAvailable))
      : c.seatsByTerm.some(t => isLow(t.available)),
  );
  const waitlisted = result.courses.some(c =>
    c.sections
      ? c.sections.some(waitlistBesideSeats)
      : c.seatsByTerm.some(t => t.available > 0 && t.waitlisted > 0),
  );
  if (waitlisted) {
    lines.push(WAITLIST_NOTE);
  }
  if (result.courses.some(c => c.seats.uncapped > 0)) {
    lines.push(MEMBERSHIP_NOTE);
  }
  if (result.total > 0) lines.push(seatDataLine(result, low));
  return lines.join('\n');
}
