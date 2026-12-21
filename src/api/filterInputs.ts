/**
 * The search filters the course API and the MCP server take, built from the
 * app's own filter registry (FILTERS in src/core/filtering/filters). Every
 * filter there that is not internal is a key of a search's `filters`, takes
 * the filter's own criteria schema, and is run by the filter itself. So a
 * filter added to the registry is searchable in the POST body, as GET
 * `<id>=<JSON>` and through MCP with no change here, and one removed from
 * it is gone from all three.
 *
 * INPUTS adjusts that default where the API reads a filter more loosely
 * than the filter panel writes it: names for department abbreviations, the
 * earliestStart/latestEnd shorthand for time windows, CRNs for blocked
 * slots, defaults, size caps, flat GET parameters and the notices saying how
 * a query was read. An entry lists only the fields it changes; the filter's
 * other fields follow as the filter has them, so a field the filter gains is
 * taken here too.
 */
import * as z from 'zod';
import { FILTERS } from '../core/filtering/filters';
import { ApiError } from './errors';
import {
  type Exposed,
  type FilterId,
  type Obj,
  type OwnShape,
  type ReadContext,
  type ParamReader,
} from './filterAdapter';
import { courseFilterInputs } from './courseFilterInputs';
import { termFilterInputs } from './termFilterInputs';
import { timeFilterInputs } from './timeFilterInputs';
import { sectionFilterInputs } from './sectionFilterInputs';

export type { FilterId, ReadContext, ParamReader } from './filterAdapter';

const INPUTS = [
  ...courseFilterInputs,
  ...termFilterInputs,
  ...sectionFilterInputs,
  ...timeFilterInputs,
] as const;
type Adapter = (typeof INPUTS)[number];
type FiltersShape = {
  [Id in FilterId]: z.ZodOptional<
    Id extends Adapter['id']
      ? ReturnType<Extract<Adapter, { id: Id }>['schema']>
      : z.ZodObject<OwnShape<Id>, z.core.$strict>
  >;
};

// Registry order is shared by schema generation, defaults and GET decoding.
// A filter without an adapter accepts its own criteria as JSON.
const exposed = FILTERS.filter(
  (filter): filter is Exposed => !('internal' in filter && filter.internal),
).map(({ id, criteria }) => {
  const adapter = INPUTS.find(input => input.id === id);
  const params = adapter?.params;
  return {
    id,
    criteria,
    adapter,
    params,
    takesJson: !params?.names.includes(id),
  } as const;
});

export function filtersSchema(obj: Obj) {
  const shape: Record<string, z.ZodType> = {};
  for (const { id, criteria, adapter } of exposed) {
    const schema = adapter
      ? adapter.schema(obj, criteria)
      : obj(criteria.shape, criteria);
    const description = adapter?.describe ?? criteria.description;
    shape[id] = description
      ? schema.optional().describe(description)
      : schema.optional();
  }
  return obj(shape as FiltersShape);
}

type FiltersInput = Partial<Record<FilterId, unknown>>;

/**
 * Each filter's criteria from a parsed `filters`, into ctx.criteria, in
 * registry order: the entry's toCriteria, or the input as it is; and for a
 * filter left out, its default. The filter's own schema has the last word,
 * so criteria it refuses are a 400 naming the filter, never a failed search.
 */
export function readFilters(filters: FiltersInput, ctx: ReadContext): void {
  for (const { id, criteria: schema, adapter } of exposed) {
    const given = filters[id];
    if (given === undefined) {
      adapter?.absent?.(ctx);
      continue;
    }
    const criteria = adapter ? adapter.toCriteria(given, ctx) : given;
    const checked = schema.safeParse(criteria);
    if (!checked.success) {
      throw new ApiError(
        `filters.${id}: ${checked.error.issues.map(i => i.message).join('; ')}`,
        400,
        checked.error.issues,
      );
    }
    ctx.criteria.set(id, checked.data);
  }
}

/** Whether every filter given picks courses rather than sections. */
export const picksCoursesOnly = (filters: FiltersInput) =>
  exposed.every(
    ({ id, adapter }) => filters[id] === undefined || adapter?.picksCourses,
  );

/** An id used as a flat parameter already has a meaning, e.g. department=CS,MA. */
export const FILTER_PARAMS: readonly string[] = exposed.flatMap(
  ({ id, params, takesJson }) => [
    ...(params?.names ?? []),
    ...(takesJson ? [id] : []),
  ],
);

/**
 * A search's `filters` from GET /courses parameters: a filter's flat ones,
 * or its id with the input as JSON (graduateLevel={"level":"undergraduate",
 * "undergradLevel":2000}), not both.
 */
export function filtersFromParams(p: ParamReader): FiltersInput {
  const filters: FiltersInput = {};
  for (const { id, params, takesJson } of exposed) {
    const flat = params?.read(p);
    if (takesJson && p.has(id)) {
      if (params && flat !== undefined) {
        const given = params.names.filter(n => p.has(n));
        p.fail(
          `${id} and ${given.join(', ')} both give filters.${id}; use one or the other.`,
        );
      }
      filters[id] = p.json(id);
    } else if (flat !== undefined) {
      filters[id] = flat;
    }
  }
  return filters;
}
