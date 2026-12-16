import type { Catalog } from '../../src/api/catalog';
import { CourseQuerySchema, runCourseQuery } from '../../src/api/query';

/**
 * Text search over the real catalog. The catalog loads in a test file's
 * beforeAll, so it is read through `getCatalog` when a search runs.
 */
export function catalogSearch(getCatalog: () => Catalog) {
  const search = (query: string, limit = 25) =>
    runCourseQuery(
      getCatalog(),
      CourseQuerySchema.parse({
        filters: { searchText: { query } },
        includeEndedTerms: true,
        limit,
      }),
    );
  const top = (query: string, n = 3) =>
    search(query, n).courses.map(c => c.code);
  return { search, top };
}
