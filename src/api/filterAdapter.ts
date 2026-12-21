import * as z from 'zod';
import { FILTERS } from '../core/filtering/filters';
import type { Catalog } from './catalog';
import { type Notice } from './notices';

type Registered = (typeof FILTERS)[number];
/** The registry's filters the API offers: all but the internal ones. */
export type Exposed = Exclude<Registered, { readonly internal: true }>;
export type FilterId = Exposed['id'];
type FilterOf<Id extends FilterId> = Extract<Exposed, { readonly id: Id }>;
export type OwnShape<Id extends FilterId> = FilterOf<Id>['criteria']['shape'];
type CriteriaOf<Id extends FilterId> = z.output<FilterOf<Id>['criteria']>;

/** z.strictObject whose unknown-key errors point into the whole query. */
export type Obj = <S extends z.core.$ZodLooseShape>(
  shape: S,
  base?: z.ZodObject,
) => z.ZodObject<S, z.core.$strict>;

/** The fields an entry gives, then the filter's own it neither gives nor omits. */
type InputShape<
  Id extends FilterId,
  F extends z.core.$ZodLooseShape,
  O extends PropertyKey,
> = F & Omit<OwnShape<Id>, keyof F | O>;

/**
 * GET /courses reads query parameters through these. They only convert
 * ("abc" becomes NaN); the schema validates.
 */
export interface ParamReader {
  has(name: string): boolean;
  str(name: string): string | undefined;
  int(name: string): number | undefined;
  num(name: string): number | undefined;
  /** true/1 and false/0; anything else as given, for the schema to refuse. */
  bool(name: string): boolean | string | undefined;
  /** Comma-separated or repeated values, trimmed, blanks dropped. */
  list(name: string): string[];
  /** A JSON object; `example` shows one in the error for anything else. */
  json(name: string, example?: string): unknown;
  /** Refuses `name` without `parent`, which it qualifies. */
  needs(name: string, parent: string): void;
  /** Refuses the request with `message`. */
  fail(message: string): never;
}

/**
 * What a search knows while reading its filters, and what reading them
 * leaves: the criteria by filter id, the notices, the ended terms left out.
 */
export interface ReadContext {
  readonly catalog: Catalog;
  /** The year searched, read before any filter: academicYear's, or the current one. */
  readonly year: number | 'all';
  readonly current: number;
  /** The current year's ended terms, when the year searched includes it. */
  readonly ended: string[];
  readonly includeEndedTerms: boolean;
  readonly criteria: Map<string, unknown>;
  readonly notices: Notice[];
  excludedEndedTerms: string[];
}

interface FilterInput<
  Id extends FilterId,
  F extends z.core.$ZodLooseShape,
  O extends keyof OwnShape<Id>,
> {
  /**
   * Fields the API takes differently from the filter, or in addition to its
   * own, in the order listed. The filter's other fields follow.
   */
  fields?: (obj: Obj) => F;
  /** The filter's own fields the API does not take: toCriteria fills them. */
  omit?: readonly O[];
  /** Rules on the input as a whole. */
  refine?: (
    schema: z.ZodObject<InputShape<Id, F, O>, z.core.$strict>,
  ) => z.ZodObject<InputShape<Id, F, O>, z.core.$strict>;
  describe?: string;
  /**
   * The filter's criteria from the parsed input; without this, the input as
   * it is. Notices about how the input was read go in ctx.notices.
   */
  toCriteria?: (
    input: z.output<z.ZodObject<InputShape<Id, F, O>>>,
    ctx: ReadContext,
  ) => CriteriaOf<Id>;
  /** When a query leaves the filter out: what applies anyway, a default. */
  absent?: (ctx: ReadContext) => void;
  /**
   * The filter picks courses rather than sections: a search with only such
   * filters leaves each row's sections out unless asked.
   */
  picksCourses?: true;
  /** Flat GET /courses parameters, besides `<id>=<JSON>` (see takesJson). */
  params?: {
    names: readonly string[];
    /** The input from them, or undefined when none is given. */
    read: (p: ParamReader) => unknown;
  };
}

/** Bind each adapter to its registry id and infer its public schema from the
 * actual fields. Only the registry loop needs a common input type. */
export function input<
  Id extends FilterId,
  F extends z.core.$ZodLooseShape = Record<never, never>,
  O extends keyof OwnShape<Id> = never,
>(id: Id, spec: FilterInput<Id, F, O>) {
  type Shape = InputShape<Id, F, O>;
  return {
    id,
    params: spec.params,
    absent: spec.absent,
    picksCourses: spec.picksCourses,
    describe: spec.describe,
    schema(obj: Obj, base: z.ZodObject) {
      const fields = spec.fields?.(obj) ?? {};
      const omitted = new Set<PropertyKey>(spec.omit);
      const inherited = Object.entries(base.shape).filter(
        ([key]) => !(key in fields) && !omitted.has(key),
      );
      const shape = { ...fields, ...Object.fromEntries(inherited) } as Shape;
      const schema = obj(shape, spec.fields || spec.omit ? undefined : base);
      return spec.refine ? spec.refine(schema) : schema;
    },
    // The query schema above has already validated this filter's input.
    toCriteria(value: unknown, ctx: ReadContext) {
      return spec.toCriteria
        ? spec.toCriteria(value as z.output<z.ZodObject<Shape>>, ctx)
        : value;
    },
  };
}
