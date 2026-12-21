/**
 * A course search, as the HTTP API and the MCP server accept it, run through
 * the web app's own FilterService. `filters` comes from the app's filter
 * registry (src/api/filterInputs.ts): keyed by filter id, each taking its
 * filter's criteria, so a filter panel's active filters map onto it one to
 * one, and a filter added to the registry is searchable here too. Where the
 * API reads a filter more loosely (names, the times shorthand, CRNs), that
 * is resolved in filterInputs.ts into the filter's own criteria.
 */
import { currentAcademicYear, type Catalog } from './catalog';
import { seatDataAge } from './calendar';
import type { CourseQuery, CourseQueryResult } from './querySchema';
import { matchQuery } from './queryMatching';
import { explainMatches } from './queryExplanations';
import { pageRows, totalsOf } from './queryRows';

export {
  CourseQuerySchema,
  type CourseQuery,
  type CourseQueryResult,
  type CourseRow,
} from './querySchema';

export function runCourseQuery(
  catalog: Catalog,
  query: CourseQuery,
): CourseQueryResult {
  const matched = matchQuery(catalog, query);
  const { read, matches } = matched;
  return {
    year: read.year,
    sort: query.sort,
    total: matches.length,
    offset: query.offset,
    ...pageRows(catalog, query, matched),
    search: matched.search,
    ...explainMatches(catalog, query, matched),
    totals: totalsOf(
      matches,
      read.year === 'all' ? currentAcademicYear(catalog) : null,
    ),
    excludedEndedTerms: read.excludedEndedTerms,
    dataAsOf: catalog.lastUpdated,
    dataAgeDays: seatDataAge(catalog),
  };
}
