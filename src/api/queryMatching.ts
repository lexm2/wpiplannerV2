import type { Course, Section } from '../types/types';
import type { FilterableSection } from '../types/filterableUnit';
import type {
  InterestListFilterCriteria,
  SearchTextFilterCriteria,
} from '../types/filters';
import { FilterService } from '../services/filtering/FilterService';
import { createFilters } from '../core/filtering/filters';
import { type ParsedQuery } from '../utils/search/query';
import { type SearchMatch } from '../utils/search/match';
import { currentAcademicYear, type Catalog } from './catalog';
import { endedTerms } from './calendar';
import { ClosedSectionsFilter } from './closedSectionsFilter';
import { EndedTermsFilter } from './endedTermsFilter';
import { readFilters, type ReadContext } from './filterInputs';
import { unpublishedYearError } from './lookup';
import {
  courseCode,
  instructorFor,
  primarySections,
  ratingOrder,
  seatTotals,
} from './serialize';
import { type CourseQuery, type CourseQueryResult } from './querySchema';

/**
 * The FilterService criteria for a query, keyed by filter id, with loose
 * names resolved and the defaults filled in: the current academic year, as
 * the filter panel's, and no sections of terms that have ended.
 */
function readQuery(catalog: Catalog, query: CourseQuery): ReadContext {
  const current = currentAcademicYear(catalog);
  // Read first: the year decides which terms have ended and which CRNs
  // can clash.
  const year = query.filters.academicYear?.year ?? current;
  if (year !== 'all') {
    const error = unpublishedYearError(catalog, year);
    if (error) throw error;
  }
  const ctx: ReadContext = {
    catalog,
    year,
    current,
    ended:
      year === current || year === 'all' ? endedTerms(catalog, current) : [],
    includeEndedTerms: query.includeEndedTerms,
    criteria: new Map(),
    notices: [],
    excludedEndedTerms: [],
  };
  // Before every other filter, so a placeholder (listed as Online, with a
  // waitlist) can neither match nor be counted.
  ctx.criteria.set('interestList', {
    includeInterestLists: query.includeInterestLists,
  } satisfies InterestListFilterCriteria);
  readFilters(query.filters, ctx);
  return ctx;
}

/** A FilterService with the filter panel's filters, as AppBootstrap wires it. */
export function filterServiceFor(
  catalog: Catalog,
  criteria: Map<string, unknown>,
): FilterService {
  const service = new FilterService();
  for (const filter of createFilters({
    rmp: catalog.rmp,
    searchIndex: () => catalog.search,
  })) {
    service.registerFilter(filter);
  }
  service.registerFilter(new EndedTermsFilter());
  service.registerFilter(new ClosedSectionsFilter());
  for (const [id, value] of criteria) {
    if (!service.addFilter(id, value)) {
      throw new Error(`Filter '${id}' rejected its criteria`);
    }
  }
  return service;
}

/**
 * The query's matches in course-list order, before paging, as
 * FilterService.filterCourses finds them, and the sections that passed
 * every filter, which companionDrops reads.
 */
function filterCatalog(
  catalog: Catalog,
  criteria: Map<string, unknown>,
): { courses: Course[]; passed: FilterableSection[] } {
  const service = filterServiceFor(catalog, criteria);
  const passed = service.apply(catalog.courses);
  const courses = service.resolveToCourses(passed);

  // As CourseList: a search keeps its relevance ranking, anything else
  // reads by department, then course number.
  const search = criteria.get('searchText') as
    SearchTextFilterCriteria | undefined;
  return {
    courses: search
      ? catalog.search.rank(courses, search.query)
      : [...courses].sort(byNumber),
    passed,
  };
}

/** The query's matches, one row per class, before sorting and paging. */
export const matchesFor = (catalog: Catalog, query: CourseQuery) =>
  collapseCrossListings(
    filterCatalog(catalog, readQuery(catalog, query).criteria).courses,
  );

const byNumber = (a: Course, b: Course) =>
  a.departmentAbbr.localeCompare(b.departmentAbbr) ||
  a.number.localeCompare(b.number);

/**
 * The matches in the order asked for; a stable sort, so ties keep the
 * relevance (or department and number) order.
 */
function sortCourses(
  courses: Course[],
  sort: CourseQuery['sort'],
  catalog: Catalog,
): Course[] {
  if (sort === 'relevance') return courses;
  if (sort === 'number') return [...courses].sort(byNumber);
  if (sort === 'openSeats') {
    // One term's seats: a student takes the course in one term, so terms
    // cannot be added (the totals line says the same).
    const open = new Map(
      courses.map(c => {
        const byTerm = new Map<string, Section[]>();
        for (const s of primarySections(c)) {
          byTerm.set(s.computedTerm, [
            ...(byTerm.get(s.computedTerm) ?? []),
            s,
          ]);
        }
        const best = Math.max(
          0,
          ...[...byTerm.values()].map(s => seatTotals(s).available),
        );
        return [c, best] as const;
      }),
    );
    return [...courses].sort((a, b) => open.get(b)! - open.get(a)!);
  }
  const best = new Map(
    courses.map(c => [c, instructorFor(c, catalog.rmp, sort)]),
  );
  return [...courses].sort((a, b) => {
    const ra = best.get(a);
    const rb = best.get(b);
    if (!ra || !rb) return (ra ? 0 : 1) - (rb ? 0 : 1);
    return ratingOrder(ra, rb, sort);
  });
}

const crnsOf = (course: Course) =>
  new Set(primarySections(course).map(s => s.crn));

/**
 * One row per class: a cross-listed course whose matching sections all
 * appear under an earlier row (DS 502 and MA 543 share CRNs) is that row,
 * listed under another code, and is dropped. Where only some sections are
 * shared, both rows stay.
 */
function collapseCrossListings(courses: Course[]): Course[] {
  const kept: Course[] = [];
  // By code and year: searching every year, PY 1731 of 2027-28 is not the
  // row RE 1731 of 2026-27 folds into.
  const key = (code: string, year: number | undefined) => `${code}@${year}`;
  const byCode = new Map<string, Course>();
  for (const course of courses) {
    const own = crnsOf(course);
    const duplicate = course.crossListedWith.some(code => {
      const prior = byCode.get(key(code, course.academicYear));
      if (!prior) return false;
      const priorCrns = crnsOf(prior);
      return own.size > 0 && [...own].every(crn => priorCrns.has(crn));
    });
    if (duplicate) continue;
    kept.push(course);
    byCode.set(key(courseCode(course), course.academicYear), course);
  }
  return kept;
}

/** A query's matches in the order asked for, and how each matched its text. */
export interface Matched {
  read: ReadContext;
  /** Every course that passed, before cross-listings collapse. */
  filtered: Course[];
  passed: FilterableSection[];
  matches: Course[];
  matchOf: Map<Course, SearchMatch>;
  /** The courses a code search names itself. */
  namedCount: number;
  codeFirst: boolean;
  parsed: ParsedQuery | null;
  topic: string | null;
  codeSearch: string | null;
  search: CourseQueryResult['search'];
}

/** Filters, collapses and sorts the catalog for a query. */
export function matchQuery(catalog: Catalog, query: CourseQuery): Matched {
  const read = readQuery(catalog, query);
  const { courses: filtered, passed } = filterCatalog(catalog, read.criteria);
  const collapsed = collapseCrossListings(filtered);

  const text = query.filters.searchText;
  const parsed = text ? catalog.search.parse(text.query) : null;
  // Instructor-only searches are about people, not topics.
  const topic = text && !text.professorOnly ? text.query : null;
  // A search naming a course by its code ("ES 3002").
  const codeSearch = topic !== null && parsed?.code?.dept ? topic : null;
  // How each course matched a text search.
  const matchOf = new Map<Course, SearchMatch>();
  if (topic !== null) {
    for (const c of collapsed)
      matchOf.set(c, catalog.search.describeMatch(c, topic));
  }
  // A code search's own course stays ahead of the courses that only name
  // it, whatever the sort: sorted by rating, MA 1022 sank below courses
  // mentioning it. Each part is sorted as asked.
  const named = collapsed.filter(c => matchOf.get(c) === 'code');
  const codeFirst =
    query.sort !== 'relevance' &&
    named.length > 0 &&
    named.length < collapsed.length;
  const matches = codeFirst
    ? [
        ...sortCourses(named, query.sort, catalog),
        ...sortCourses(
          collapsed.filter(c => matchOf.get(c) !== 'code'),
          query.sort,
          catalog,
        ),
      ]
    : sortCourses(collapsed, query.sort, catalog);

  const kinds = [...matchOf.values()];
  const every = (allowed: SearchMatch[]) =>
    kinds.length > 0 && kinds.every(m => allowed.includes(m));
  const search =
    text && parsed
      ? {
          query: text.query,
          onlyMentions: every(['mentions', 'scattered']),
          descriptionOnly:
            parsed.words.length >= 2 && every(['description', 'scattered']),
        }
      : null;

  return {
    read,
    filtered,
    passed,
    matches,
    matchOf,
    namedCount: named.length,
    codeFirst,
    parsed,
    topic,
    codeSearch,
    search,
  };
}
