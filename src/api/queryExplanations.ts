import type { Course } from '../types/types';
import type { FilterableSection } from '../types/filterableUnit';
import { getAllSections } from '../utils/courseUtils';
import { MAX_QUERY_WORDS } from '../utils/search/query';
import { currentAcademicYear, type Catalog } from './catalog';
import { yearLabel } from './calendar';
import { companionDrops, dropNotice, judgesCompanions } from './companionDrops';
import { suggestInstructors } from './instructors';
import { knownTermNotes } from './knownTerms';
import { echo } from './errors';
import { notice, type Notice } from './notices';
import { andList, one } from './text';
import { type FilterId } from './filterInputs';
import { courseCode, primarySections, termsOf } from './serialize';
import {
  type CourseQuery,
  type CourseQueryResult,
  type LeftOut,
  type Relaxation,
  LOOSE_LIMIT,
} from './querySchema';
import { matchesFor, filterServiceFor, type Matched } from './queryMatching';

/**
 * Filters given in a form that lets every course through: run alone on the
 * year's sections, they keep every one (the full credit range, every level,
 * mode, term or offering category, an availability or rating filter with
 * no bound). Leaving one out changes nothing, so an empty search never
 * blames or reruns it. Asking the filters themselves, rather than listing
 * what "everything" means for each, keeps this true as they change: a
 * level range of 1-9 drops a course number without digits.
 */
function unrestrictiveFilters(
  catalog: Catalog,
  query: CourseQuery,
  criteria: Map<string, unknown>,
): FilterId[] {
  const always = ['academicYear', 'interestList'] as const;
  const base = always.map(id => [id, criteria.get(id)] as const);
  const kept = (...extra: (readonly [string, unknown])[]) =>
    filterServiceFor(catalog, new Map([...base, ...extra])).apply(
      catalog.courses,
    ).length;
  const all = kept();
  return (Object.keys(query.filters) as FilterId[]).filter(
    id =>
      id !== 'academicYear' &&
      criteria.has(id) &&
      kept([id, criteria.get(id)]) === all,
  );
}

/**
 * The same search with each given filter left out in turn, so an empty
 * result can say which filter emptied it. The year stays: it is a choice
 * of what can be scheduled, not a narrowing. Filters that let everything
 * through are skipped; every other one is tried (one rerun per filter, each
 * a few milliseconds, and only for an empty search).
 *
 * Ordered by blame, most to blame first. The text search says what the
 * student is looking for, and the other filters narrow it, so a filter
 * that brings back the course a code names comes first (ES 3002 with
 * avoid W 10-11: times), the one bringing back least besides it ahead,
 * and the search itself comes after every other filter that finds
 * anything; the rest by how many courses come back.
 */
function relax(
  catalog: Catalog,
  query: CourseQuery,
  skip: FilterId[],
  codeSearch: string | null,
): Relaxation[] {
  const ids = (Object.keys(query.filters) as FilterId[]).filter(
    id =>
      id !== 'academicYear' &&
      query.filters[id] !== undefined &&
      !skip.includes(id),
  );
  // A lone search, left out, finds the whole year: nothing worth saying.
  if (ids.length === 1 && ids[0] === 'searchText') return [];
  const rank = (r: Relaxation) =>
    r.restores.length ? 0 : r.filter === 'searchText' ? 2 : 1;
  return ids
    .map(filter => {
      const filters = { ...query.filters };
      delete filters[filter];
      const found = matchesFor(catalog, { ...query, filters });
      const restores =
        codeSearch !== null && filter !== 'searchText'
          ? found
              .filter(
                c => catalog.search.describeMatch(c, codeSearch) === 'code',
              )
              .map(courseCode)
          : [];
      return {
        filter,
        total: found.length,
        terms: termsOf(found.flatMap(primarySections)),
        restores,
      };
    })
    .sort((a, b) => {
      const helps = (r: Relaxation) => (r.total > 0 ? 0 : 1);
      // Among filters that bring the named course back, the smallest
      // change: the one that brings back least besides.
      const order = rank(a) === 0 ? a.total - b.total : b.total - a.total;
      return helps(a) - helps(b) || rank(a) - rank(b) || order;
    });
}

/**
 * For a code search that found nothing, the named courses the ended-term
 * and interest-list defaults left out: "BME 4023" ran only in A, which has
 * ended, and "No matching courses" read as no such course. One rerun per
 * default in force.
 */
function leftOutByDefaults(
  catalog: Catalog,
  query: CourseQuery,
  codeSearch: string | null,
): LeftOut[] {
  if (codeSearch === null) return [];
  const options = [
    { reason: 'endedTerms', key: 'includeEndedTerms' },
    { reason: 'interestLists', key: 'includeInterestLists' },
  ] as const;
  return options.flatMap(({ reason, key }) => {
    if (query[key]) return [];
    const found = matchesFor(catalog, { ...query, [key]: true }).filter(
      c => catalog.search.describeMatch(c, codeSearch) === 'code',
    );
    if (!found.length) return [];
    const sections = found.flatMap(c => getAllSections(c));
    return [
      {
        reason,
        codes: found.map(courseCode),
        terms: termsOf(
          reason === 'interestLists'
            ? sections.filter(s => s.isInterestList)
            : sections,
        ),
      },
    ];
  });
}

// A query asking to register, rather than for a topic.
const REGISTRATION_RE =
  /\b(register|registering|registration|enroll|enrol|enrolling|enrollment|sign(ing)? ?up)\b/i;

const REGISTRATION_NOTE =
  'Registration is in WPI Workday, with the CRNs listed here; this catalog is read-only and cannot register anyone.';

/**
 * "Hybrid: none in 2026-27 matching the other filters." for each delivery
 * mode asked for alongside others that no matching section has.
 */
function missingModes(
  query: CourseQuery,
  matches: Course[],
  year: number | 'all',
): Notice[] {
  const modes = query.filters.deliveryMode?.modes ?? [];
  if (modes.length < 2 || matches.length === 0) return [];
  const found = new Set(
    matches.flatMap(c =>
      getAllSections(c).map(s => s.deliveryMode.toLowerCase()),
    ),
  );
  const where = year === 'all' ? 'any year' : yearLabel(year);
  return modes
    .filter(m => !found.has(m.toLowerCase()))
    .map(m =>
      notice(
        'deliveryModeMissing',
        `${m}: none in ${where} matching the other filters.`,
      ),
    );
}

/** "Did you mean Gillian Smith?" for a search that found nothing. */
function instructorNotice(inYear: Course[], query: string): Notice[] {
  const names = suggestInstructors(inYear, query);
  if (!names.length) return [];
  return [
    notice(
      'instructorSuggested',
      `No instructor is named "${echo(query)}"; did you mean ${names.join(' or ')}? Search their courses with filters.searchText {query: "${names[0]}", professorOnly: true}.`,
    ),
  ];
}

/** '"AI" read as AI or artificial intelligence.', for each acronym in the query. */
function acronymNotices(catalog: Catalog, words: string[]): Notice[] {
  return words.flatMap(word => {
    const expansions = catalog.search.acronymExpansions(word);
    if (!expansions.length) return [];
    return [
      notice(
        'acronymRead',
        `"${word.toUpperCase()}" read as ${word.toUpperCase()} or ${expansions.join(' or ')}.`,
      ),
    ];
  });
}

const SORT_NOTICE: Record<Exclude<CourseQuery['sort'], 'relevance'>, string> = {
  rating:
    'Sorted by the best-rated lecture instructor; averages on 5+ ratings rank above those on fewer, unrated last.',
  difficulty:
    'Sorted by the easiest-rated lecture instructor (shown as "easiest rated"); averages on 5+ ratings rank above those on fewer, unrated last.',
  openSeats:
    "Sorted by open seats in the matching sections of the course's best term, most first (seats of different terms are not added).",
  number: 'Sorted by department, then course number.',
};

/** Notices for courses lost through their labs and discussions alone. */
function companionNotices(
  criteria: Map<string, unknown>,
  passed: FilterableSection[],
  matches: Course[],
): Notice[] {
  if (!judgesCompanions(criteria)) return [];
  return companionDrops(passed, matches, criteria).map(drop =>
    notice('companionsDropped', dropNotice(drop)),
  );
}

/** The notices, and for a search that missed, what to change. */
export function explainMatches(
  catalog: Catalog,
  query: CourseQuery,
  m: Matched,
): Pick<
  CourseQueryResult,
  'notices' | 'relaxations' | 'unrestrictive' | 'leftOut'
> {
  const { read, matches, namedCount, parsed, topic, codeSearch } = m;
  const text = query.filters.searchText;
  const inYear = catalog.courses.filter(
    c => read.year === 'all' || c.academicYear === read.year,
  );
  const notices = [
    ...(topic !== null
      ? knownTermNotes(topic, inYear).map(n => notice('knownTerm', n))
      : []),
    ...read.notices,
    ...companionNotices(read.criteria, m.passed, m.filtered),
  ];
  const unrestrictive =
    matches.length === 0
      ? unrestrictiveFilters(catalog, query, read.criteria)
      : [];
  const relaxations =
    matches.length === 0
      ? relax(catalog, query, unrestrictive, codeSearch)
      : [];
  // The named course itself missing, even with mentions of it listed.
  const leftOut =
    namedCount === 0 ? leftOutByDefaults(catalog, query, codeSearch) : [];
  if (codeSearch !== null && namedCount === 0 && leftOut.length === 0) {
    // Only courses that mention the code are listed; say where the course
    // itself runs, so "no CS 2102 in C" is not read as "no CS 2102".
    const own = inYear.filter(
      c => catalog.search.describeMatch(c, codeSearch) === 'code',
    );
    if (own.length) {
      notices.push(
        notice(
          'codeElsewhere',
          `${andList(own.map(courseCode))} ${own.length === 1 ? 'has' : 'have'} no section under these filters; ${own.map(c => `${courseCode(c)} runs in ${termsOf(primarySections(c)).join(', ') || 'no term'}`).join('; ')}. The courses listed only mention ${own.length === 1 ? 'it' : 'them'}.`,
        ),
      );
    }
  }
  if (matches.length === 0 && text) {
    notices.push(...instructorNotice(inYear, text.query));
  }
  if (matches.length > 0 && query.offset >= matches.length) {
    notices.push(
      notice(
        'offsetPastEnd',
        `Offset ${query.offset} is past the end: there are only ${matches.length} matching courses.`,
      ),
    );
  }
  if (topic !== null && parsed)
    notices.push(...acronymNotices(catalog, parsed.words));
  const ignored = parsed?.ignored ?? [];
  if (ignored.length) {
    notices.push(
      notice(
        'wordsIgnored',
        `Searched by the first ${MAX_QUERY_WORDS} distinct words; ignored: ${echo(ignored.join(' '))}. Use one or two topic words.`,
      ),
    );
  }
  if (query.sort !== 'relevance') {
    notices.push(
      notice(
        'sorted',
        SORT_NOTICE[query.sort] +
          (m.codeFirst
            ? ` The ${one(namedCount, 'course', 'courses')} the code names ${one(namedCount, 'comes', 'come')} first, then the rest in that order.`
            : ''),
      ),
    );
  }
  notices.push(...missingModes(query, matches, read.year));
  if (text && REGISTRATION_RE.test(text.query))
    notices.push(notice('registration', REGISTRATION_NOTE));
  if (m.search?.descriptionOnly && query.limit === undefined) {
    if (matches.length > LOOSE_LIMIT) {
      notices.push(
        notice(
          'closestOnly',
          `No course name has these words, only descriptions: listing the closest ${LOOSE_LIMIT} of ${matches.length}. Pass limit for more, or search one or two topic words.`,
        ),
      );
    }
  }
  if (read.year === 'all') {
    notices.push(
      notice(
        'allYears',
        `Searching every year; only ${yearLabel(currentAcademicYear(catalog))} can be scheduled.`,
      ),
    );
  }
  return { notices, relaxations, unrestrictive, leftOut };
}
