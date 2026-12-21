/** get_course and plan_course as text, and get_course's structured digest. */
import type {
  CourseDetail,
  InstructorView,
  SectionView,
} from '../../api/serialize';
import type { CoursePlan } from '../../api/lookup';
import type { DateSpan, TermLetter } from '../../api/calendar';
import { termPhase, yearLabel } from '../../api/calendar';
import type { Notice } from '../../api/notices';
import { plural } from '../../api/text';
import { escapeRegExp } from '../../utils/escapeRegExp';
import { isUncapped } from '../../utils/seats';
import { ownDates } from '../../api/serialize';
import { STATEMENT_HEADING } from '../../utils/statementHeadings';
import {
  messages,
  credits,
  isLow,
  type SeatData,
  seatDataLine,
  type Rating,
  WAITLIST_NOTE,
  MEMBERSHIP_NOTE,
  waitlistBesideSeats,
  briefLine,
} from './shared';

const CATEGORY_TEXT: Record<1 | 2 | 3, string> = {
  1: 'Cat. I (offered every year)',
  2: 'Cat. II (offered at least every other year)',
  3: 'Cat. III (offered occasionally)',
};

const NO_STATEMENT = 'none in a separate field; see the description.';

/**
 * The description, then its prerequisite and background statements on lines
 * of their own, cut from the description so they are not read twice.
 */
function describe(c: {
  description: string;
  prerequisites: string | null;
  recommendedBackground: string | null;
}): string[] {
  let description = c.description;
  const cut = (marker: string, statement: string | null) => {
    if (!statement) return;
    description = description.replace(
      new RegExp(`\\s*${marker}\\s*${escapeRegExp(statement)}\\.?`, 'i'),
      ' ',
    );
  };
  cut(STATEMENT_HEADING.recommendedBackground, c.recommendedBackground);
  cut(STATEMENT_HEADING.prerequisites, c.prerequisites);
  const lines: string[] = [];
  description = description.replace(/\s{2,}/g, ' ').trim();
  if (description) lines.push(`Description: ${description}`);
  // Said either way, so a missing line cannot read as "not shown". Neither
  // says "none": a statement the parser missed may still be in the prose.
  lines.push(
    c.prerequisites
      ? `Prerequisites (as the description states): ${c.prerequisites}`
      : `Prerequisites: ${NO_STATEMENT}`,
  );
  const background = c.recommendedBackground?.replace(/\.$/, '');
  lines.push(
    background
      ? `Recommended background: ${background}.`
      : `Recommended background: ${NO_STATEMENT}`,
  );
  return lines;
}

/** A course-detail section as the text shows it: one line's worth. */
interface SectionDigest {
  crn: number;
  number: string;
  term: string;
  kind: SectionView['kind'];
  /** For a lab or discussion: the lecture CRNs it goes with. */
  pairsWith: number[];
  /** "MTRF 10:00-10:50", "Async" or "TBD"; periods joined by "; ". */
  meets: string;
  location: string;
  /** Names; their ratings are listed once, in the digest's `ratings`. */
  instructors: string[];
  seats: number;
  seatsAvailable: number;
  overEnrolled?: number;
  waitlist: number;
  status: string;
  deliveryMode: string;
  meetsWith: string[];
  /** Only when the section starts or ends apart from its term. */
  startDate?: string;
  endDate?: string;
}

/** The section's instructors over all its periods, each once. */
function instructorsOf(s: SectionView): InstructorView[] {
  const people = new Map<string, InstructorView>();
  for (const p of s.periods)
    for (const i of p.instructors) people.set(i.name, i);
  return [...people.values()];
}

function digestSection(
  s: SectionView,
  term: DateSpan | undefined,
): SectionDigest {
  const dates = ownDates(s, term);
  return {
    crn: s.crn,
    number: s.number,
    term: s.term,
    kind: s.kind,
    pairsWith: s.pairsWith,
    meets: s.meets,
    location: s.location,
    instructors: instructorsOf(s).map(i => i.name),
    seats: s.seats,
    seatsAvailable: s.seatsAvailable,
    ...(s.overEnrolled && { overEnrolled: s.overEnrolled }),
    waitlist: s.waitlist,
    status: s.status,
    deliveryMode: s.deliveryMode,
    meetsWith: s.meetsWith,
    ...(dates && { startDate: dates.start, endDate: dates.end }),
  };
}

function viewLine(s: SectionView, term: DateSpan | undefined): string {
  const line = briefLine(
    { ...s, instructors: instructorsOf(s), dates: ownDates(s, term) },
    false,
  );
  return s.meetsWith.length
    ? `${line} | meets with ${s.meetsWith.join(', ')}`
    : line;
}

/**
 * get_course's structuredContent: the same course the text shows, with
 * the same sections (the same terms, interest lists and full sections
 * left out) at the same detail, so the data costs about what the text
 * does. HTTP sends the full CourseDetail.
 */
export function courseDigest(
  d: CourseDetail,
  notices: Notice[],
  { dataAsOf, dataAgeDays }: SeatData,
  termDates: Partial<Record<TermLetter, DateSpan>> | null,
) {
  return {
    id: d.id,
    code: d.code,
    name: d.name,
    year: d.year,
    credits: d.credits,
    department: d.department,
    departmentName: d.departmentName,
    isGraduate: d.isGraduate,
    category: d.category,
    effectiveCategory: d.effectiveCategory,
    degreeAttributes: d.degreeAttributes,
    crossListedWith: d.crossListedWith,
    courseTypes: d.courseTypes,
    description: d.description,
    prerequisites: d.prerequisites,
    recommendedBackground: d.recommendedBackground,
    nextYear: d.nextYear,
    earlyEntry: d.earlyEntry,
    omitted: d.omitted,
    ratings: ratingsOf(d.sections),
    dataAsOf,
    dataAgeDays,
    notices,
    // Fields left out at their common value, as the text leaves them out.
    sectionDefaults: SECTION_DEFAULTS,
    sections: d.sections.map(s =>
      withoutDefaults(digestSection(s, termDates?.[s.term as TermLetter])),
    ),
  };
}

/** Rate My Professor numbers per instructor shown, rated ones only. */
function ratingsOf(sections: SectionView[]) {
  const ratings: Record<string, Omit<Rating, 'url'>> = {};
  for (const i of sections.flatMap(instructorsOf)) {
    if (!i.rmp) continue;
    const { rating, difficulty, wouldTakeAgain, numRatings } = i.rmp;
    ratings[i.name] = { rating, difficulty, wouldTakeAgain, numRatings };
  }
  return ratings;
}

const SECTION_DEFAULTS = {
  status: 'Open',
  deliveryMode: 'In-Person',
  waitlist: 0,
  location: '',
  pairsWith: [] as number[],
  meetsWith: [] as string[],
};

function withoutDefaults(s: SectionDigest): Partial<SectionDigest> {
  const out: Partial<SectionDigest> = { ...s };
  for (const [key, value] of Object.entries(SECTION_DEFAULTS)) {
    const k = key as keyof typeof SECTION_DEFAULTS;
    const v = s[k];
    if (Array.isArray(v) ? v.length === 0 : v === value) delete out[k];
  }
  return out;
}

const KIND_HEADING = {
  lecture: 'Lectures',
  standaloneLab: 'Labs (standalone)',
  discussion: 'Discussions',
  lab: 'Labs',
} as const;

/** "any lecture", "all but BL01" or "with BL02, BL05" for a companion. */
function pairing(s: SectionView, lectures: SectionView[]): string {
  const names = (crns: number[]) =>
    lectures.filter(l => crns.includes(l.crn)).map(l => l.number);
  if (lectures.every(l => s.pairsWith.includes(l.crn))) return 'any lecture';
  const missing = lectures
    .filter(l => !s.pairsWith.includes(l.crn))
    .map(l => l.crn);
  if (lectures.length >= 4 && missing.length <= 2) {
    return `all lectures but ${names(missing).join(', ')}`;
  }
  return `with ${names(s.pairsWith).join(', ')}`;
}

/** A term under way: late adds need approval. */
const inProgress = (dates: DateSpan) =>
  `in progress (started ${dates.start}): adding late may need instructor or registrar approval`;

function termBlock(
  term: string,
  sections: SectionView[],
  dates: DateSpan | undefined,
  today: string,
  tentative: boolean,
): string[] {
  const span = dates ? ` (${dates.start} to ${dates.end})` : '';
  const phase = dates && termPhase(dates, today);
  const ended = phase === 'ended' ? ', ENDED: can no longer be taken' : '';
  const early = tentative
    ? ', TENTATIVE: early entry, not yet published or registrable'
    : '';
  const running =
    !tentative && phase === 'inProgress' ? `, ${inProgress(dates!)}` : '';
  const lines = [`${term} term${span}${ended}${running}${early}:`];
  const lectures = sections.filter(s => s.kind === 'lecture');
  for (const kind of Object.keys(KIND_HEADING) as SectionView['kind'][]) {
    const ofKind = sections.filter(s => s.kind === kind);
    if (!ofKind.length) continue;
    const companion = kind === 'discussion' || kind === 'lab';
    const notes = companion ? ofKind.map(s => pairing(s, lectures)) : [];
    const shared = notes.length && notes.every(n => n === notes[0]);
    lines.push(
      ` ${KIND_HEADING[kind]}${shared ? ` (${notes[0]} this term)` : ''}:`,
    );
    ofKind.forEach((s, i) => {
      const note = companion && !shared ? ` | ${notes[i]}` : '';
      lines.push(`  ${viewLine(s, dates)}${note}`);
    });
  }
  return lines;
}

export function renderCourse(
  d: CourseDetail,
  notices: Notice[],
  context: SeatData & {
    termDates: Partial<Record<TermLetter, DateSpan>> | null;
    today: string;
  },
): string {
  const lines: string[] = [];
  lines.push(
    [
      `${d.code} ${d.name}`,
      d.year !== null ? yearLabel(d.year) : null,
      credits(d),
      d.departmentName,
      d.isGraduate ? 'graduate' : 'undergraduate',
    ]
      .filter(Boolean)
      .join(' | '),
  );
  lines.push(...messages(notices));

  const facts: string[] = [];
  facts.push(
    `Offering: ${
      d.effectiveCategory
        ? CATEGORY_TEXT[d.effectiveCategory] +
          (d.effectiveCategory !== d.category
            ? ' - the catalog lists Cat. I, but the description says alternating years'
            : '')
        : 'no category on record'
    }`,
  );
  facts.push(attributesFact(d.degreeAttributes));
  if (d.courseTypes.length) facts.push(`Type: ${d.courseTypes.join(', ')}`);
  facts.push(
    d.crossListedWith.length
      ? `Also listed as ${d.crossListedWith.join(', ')} (same class, register under either)`
      : 'Cross-listed: none',
  );
  lines.push(facts.join(' | '));
  if (d.nextYear) lines.push(`Next year: ${d.nextYear.summary}`);
  lines.push(...describe(d));

  const hidden: string[] = [];
  const { omitted } = d;
  if (omitted.endedTerms.length)
    hidden.push(
      `${omitted.endedTerms.join(', ')} term (ended; includeEndedTerms: true shows it)`,
    );
  if (omitted.otherTerms.length)
    hidden.push(`${omitted.otherTerms.join(', ')} term (not asked for)`);
  if (omitted.interestLists.length)
    hidden.push(
      `interest lists for ${omitted.interestLists.join(', ')} (placeholders to join before sections open)`,
    );
  if (omitted.fullSections)
    hidden.push(
      `${plural(omitted.fullSections, 'full section')} (includeFull: true)`,
    );
  if (hidden.length) lines.push(`Not shown: ${hidden.join('; ')}.`);

  if (d.sections.length === 0) {
    lines.push('No sections to show.');
    return lines.join('\n');
  }

  lines.push('Status and mode shown only when not Open / In-Person.');
  if (d.lectureGroups.some(g => g.labs.length || g.discussions.length)) {
    lines.push(
      'Take one lecture plus one of each companion kind (lab, discussion) listed for it.',
    );
  }

  const terms = [...new Set(d.sections.map(s => s.term))];
  for (const term of terms) {
    lines.push(
      ...termBlock(
        term,
        d.sections.filter(s => s.term === term),
        context.termDates?.[term as TermLetter],
        context.today,
        d.earlyEntry,
      ),
    );
  }
  if (d.sections.some(waitlistBesideSeats)) lines.push(WAITLIST_NOTE);
  if (d.sections.some(isUncapped)) lines.push(MEMBERSHIP_NOTE);
  lines.push(
    seatDataLine(
      context,
      d.sections.some(s => isLow(s.seatsAvailable)),
    ),
  );
  return lines.join('\n');
}

function attributesFact(attributes: string[]): string {
  return attributes.length
    ? `Counts toward: ${attributes.join(', ')}`
    : 'Degree attributes: none on record (tags are incomplete; see the degree audit)';
}

export function renderPlan(plan: CoursePlan, notices: Notice[]): string {
  const c = plan.course;
  const lines = [
    `${c.code} ${c.name} | planning for ${yearLabel(plan.forecast.year)} | ${credits(c)}`,
    ...messages(notices),
    plan.forecast.summary,
  ];
  lines.push(
    [
      attributesFact(c.degreeAttributes),
      c.crossListedWith.length
        ? `Also listed as ${c.crossListedWith.join(', ')}`
        : 'Cross-listed: none',
    ].join(' | '),
  );
  lines.push(...describe(c));
  lines.push(
    `For this year's sections and times, call get_course without a year.`,
  );
  return lines.join('\n');
}
