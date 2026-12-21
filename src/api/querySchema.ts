import * as z from 'zod';
import { type SearchMatch } from '../utils/search/match';
import { type Notice } from './notices';
import { strictObject } from './schemaHints';
import { filtersSchema } from './filterInputs';
import { type CourseSummary, type SectionBrief } from './serialize';

export const DEFAULT_LIMIT = 25;
/**
 * The default page when a search of several words matches only course
 * descriptions ("alternate years": 79 rows of noise); the closest few say
 * as much as the rest.
 */
export const LOOSE_LIMIT = 5;
const SORTS = [
  'relevance',
  'rating',
  'difficulty',
  'openSeats',
  'number',
] as const;
const MAX_LIMIT = 200;

/** A strict object whose unknown-key errors point into the whole query. */
const obj = <S extends z.core.$ZodLooseShape>(shape: S, base?: z.ZodObject) =>
  strictObject(shape, querySchema, base);

const FiltersSchema = filtersSchema(obj);

export const CourseQuerySchema = obj({
  filters: FiltersSchema.default({}).describe(
    'Filters by id; every one given must match. Omit a filter to not restrict on it.',
  ),
  includeEndedTerms: z
    .boolean()
    .default(false)
    .describe(
      'Default false: in the current year, sections of terms that have already ended are left out (the response says which). Terms named in filters.term are always kept.',
    ),
  includeInterestLists: z
    .boolean()
    .default(false)
    .describe(
      'Default false: interest-list placeholders (no times; joined before real sections open) are left out before any filter is applied.',
    ),
  includeSections: z
    .boolean()
    .optional()
    .describe(
      'List the matching lecture sections under each course (CRN, term, times, instructor, seats). Default: on when any filter beyond searchText, department and academicYear is given.',
    ),
  sort: z
    .enum(SORTS)
    .default('relevance')
    .describe(
      'Default "relevance": by relevance with searchText, else by department and number. ' +
        '"rating": best-rated lecture instructor first, those with 5+ ratings above those with fewer (as "top"), unrated last. ' +
        '"difficulty": easiest-rated instructor first, by the same rule. "openSeats": most open seats in one term of the matching sections first (terms are not added). ' +
        '"number": department, then course number. Ties keep the relevance order.',
    ),
  offset: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe('Results to skip, for paging.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_LIMIT)
    .optional()
    .describe(
      `Page size, 1-${MAX_LIMIT}; default ${DEFAULT_LIMIT}, or ${LOOSE_LIMIT} when a search of several words matches no course name, only descriptions.`,
    ),
});

export type CourseQuery = z.infer<typeof CourseQuerySchema>;

/** For unknown-key errors: where each key does belong. */
function querySchema(): unknown {
  return CourseQuerySchema;
}

/** A lab or discussion under a search row, and the row's lectures it goes with. */
export type CompanionBrief = SectionBrief & { pairsWith: number[] };

export interface CourseRow extends CourseSummary {
  /** The matching lecture (or standalone lab) sections, with includeSections. */
  sections?: SectionBrief[];
  /** With sections: the labs and discussions that passed every filter. */
  companions?: CompanionBrief[];
  /** With searchText: how the course matched it (see SearchMatch). */
  match?: SearchMatch;
  /**
   * Searching every year: the course is one of an unpublished year's early
   * entries, its term and time tentative and nothing schedulable, so it
   * lists no sections.
   */
  earlyEntry?: true;
}

export interface CourseQueryResult {
  /** The year searched. */
  year: number | 'all';
  /** The order asked for; under "difficulty", topInstructor is the easiest rated. */
  sort: CourseQuery['sort'];
  /** Matching courses across all pages, cross-listings counted once. */
  total: number;
  offset: number;
  limit: number;
  courses: CourseRow[];
  /**
   * Over every matching course on every page: open seats and sections
   * (lectures, or standalone labs for lab-only courses), each CRN once, so a
   * cross-listed class counts once.
   */
  totals: SearchTotals;
  /** Terms whose sections were left out for having ended. */
  excludedEndedTerms: string[];
  /** When the seat counts were read from WPI. */
  dataAsOf: string | null;
  /** Whole days since then (see seatDataAge). */
  dataAgeDays: number | null;
  /** Things the caller should know about how the query was read. */
  notices: Notice[];
  /**
   * With searchText: the query, and whether every match only mentions it:
   * none has it in its name, code or department, its words together in a
   * description, or an instructor or room matching it; and whether a
   * query of several words matched only descriptions, no course name, code
   * or section (the page then defaults to LOOSE_LIMIT rows).
   */
  search: {
    query: string;
    onlyMentions: boolean;
    descriptionOnly: boolean;
  } | null;
  /**
   * When nothing matched: for each filter given that can narrow anything,
   * how many courses match without it, and in which terms, most to blame
   * first. Every such filter is tried.
   */
  relaxations: Relaxation[];
  /**
   * When nothing matched: filters given that allow every course as given
   * (the whole credit range, every level or mode), so cannot be to blame
   * and are not tried.
   */
  unrestrictive: string[];
  /**
   * When a code search did not find the course it names: the ones a default
   * left out, because they run only in terms that have ended or are only
   * interest lists so far, with the terms. Empty otherwise.
   */
  leftOut: LeftOut[];
}

export interface LeftOut {
  reason: 'endedTerms' | 'interestLists';
  /** The courses the code names that the option would bring back. */
  codes: string[];
  /** Their terms: the ended ones, or those with an interest list. */
  terms: string[];
}

export interface TermTotals {
  /** Open seats in the capped sections. */
  openSeats: number;
  /** Sections with a seat cap. */
  sections: number;
  /** Sections without one (team and ensemble placeholders), not counted. */
  uncapped: number;
}

export interface SearchTotals extends TermTotals {
  courses: number;
  /** The same per term, A-D then F/S. */
  byTerm: (TermTotals & { term: string })[];
  /**
   * Searching every year: the one year whose sections the seats count (the
   * current one), since another year's B seats are not this B's. Else null.
   */
  seatsYear: number | null;
}

export interface Relaxation {
  /** The filter left out, as keyed in `filters`. */
  filter: string;
  total: number;
  /** Terms the courses found without it run in. */
  terms: string[];
  /**
   * With a searchText naming a course by code: the codes it names that
   * leaving this filter out brings back (["ES 3002"]); else empty.
   */
  restores: string[];
}
