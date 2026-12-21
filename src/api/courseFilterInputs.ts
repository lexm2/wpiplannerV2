import * as z from 'zod';
import { ApiError, echo } from './errors';
import { notice } from './notices';
import {
  DELIVERY_MODES,
  resolveDegreeAttributes,
  resolveDepartments,
} from './lookup';
import { caseless } from './schemaHints';
import { input } from './filterAdapter';

/** Longest searchText.query: a code and a few words fit many times over. */
const MAX_QUERY_CHARS = 200;
/** Longest department or degree-attribute name, and how many of them. */
const MAX_NAME_CHARS = 100;
const MAX_NAMES = 30;
/** Names a caller may give loosely, as the department and degree filters take them. */
const names = (description: string) =>
  z
    .array(z.string().trim().min(1).max(MAX_NAME_CHARS))
    .min(1)
    .max(MAX_NAMES)
    .describe(description);

export const courseFilterInputs = [
  input('searchText', {
    fields: () => ({
      query: z
        .string()
        .trim()
        .min(1)
        .max(MAX_QUERY_CHARS)
        .describe(
          'A course code ("MA 1022", "CS2102"; "CS 21" for every CS 21xx) finds that course first, then courses whose description names it (marked "mentions"); words after a code narrow it ("MA 1022 calculus"). ' +
            'A department name or abbreviation alone ("computer science", "CS") lists its courses by number. ' +
            'Otherwise words, ALL of which must match somewhere: code, name, description, department, degree attributes, instructor or room. ' +
            'Words of 3 letters or fewer match whole words only, and acronyms the catalog spells out ("AI" finds Artificial Intelligence); I-IV equal 1-4; words of 5+ letters tolerate a typo. ' +
            'Name matches rank above description matches, and the response says when no course is mainly about the words. Use one or two topic words ("robotics", "game design"), not sentences.',
        ),
      professorOnly: z
        .boolean()
        .optional()
        .describe('Match the words against instructor names only.'),
    }),
    toCriteria: (search, ctx) => {
      // No letter or digit survives tokenizing: as a filter it would match
      // every course, which reads as a search that found them all.
      const parsed = ctx.catalog.search.parse(search.query);
      if (!parsed.code && parsed.words.length === 0) {
        throw new ApiError(
          `"${echo(search.query)}" has no searchable words; the catalog is searched in English (letters and digits).`,
        );
      }
      return search;
    },
    picksCourses: true,
    params: {
      names: ['q', 'professorOnly'],
      read: p => {
        p.needs('professorOnly', 'q');
        return p.has('q')
          ? { query: p.str('q'), professorOnly: p.bool('professorOnly') }
          : undefined;
      },
    },
  }),

  input('department', {
    fields: () => ({
      departments: names(
        'Abbreviations ("CS", "MA") or full names ("Computer Science"), any case.',
      ),
    }),
    toCriteria: (department, ctx) => {
      const { abbrs, notes } = resolveDepartments(
        ctx.catalog,
        department.departments,
      );
      ctx.notices.push(...notes.map(m => notice('departmentRead', m)));
      return { ...department, departments: abbrs };
    },
    picksCourses: true,
    params: {
      names: ['department'],
      read: p =>
        p.has('department') ? { departments: p.list('department') } : undefined,
    },
  }),

  input('creditRange', {
    fields: () => ({ min: z.number().min(0), max: z.number().min(0) }),
    refine: s => s.refine(c => c.max >= c.min, 'max must be at least min'),
    describe:
      'Keep courses whose credit range overlaps [min, max]. A standard WPI course is 1/3 unit = 3 credits.',
    params: {
      names: ['minCredits', 'maxCredits'],
      read: p => {
        if (!p.has('minCredits') && !p.has('maxCredits')) return undefined;
        // An open end is no bound: minCredits=200 alone is 200 and up.
        const min = p.num('minCredits') ?? 0;
        return { min, max: p.num('maxCredits') ?? Math.max(100, min) };
      },
    },
  }),

  input('graduateLevel', {
    params: {
      names: ['level'],
      read: p => (p.has('level') ? { level: p.str('level') } : undefined),
    },
  }),

  input('courseLevel', {
    fields: () => ({
      min: z.number().int().min(1).max(9).optional(),
      max: z.number().int().min(1).max(9).optional(),
    }),
    refine: s =>
      s.refine(
        c => c.min === undefined || c.max === undefined || c.max >= c.min,
        'max must be at least min',
      ),
    describe:
      'Bounds on the first digit of the course number: 1 = 1000-level (MA 1022), 4 = 4000-level; 1-4 undergraduate, 5+ graduate (DS 502 and CS 5007 are both 5). {min: 3, max: 4} for upper-level undergraduate.',
    params: {
      names: ['minLevel', 'maxLevel'],
      read: p =>
        p.has('minLevel') || p.has('maxLevel')
          ? { min: p.int('minLevel'), max: p.int('maxLevel') }
          : undefined,
    },
  }),

  input('degreeAttribute', {
    fields: () => ({
      attributes: names(
        'Degree requirements a course counts toward, any of them: "Humanities and Arts", "Social Sciences", "Capstone Design Experience"... (get_catalog_info lists all, with counts). Case-insensitive; a unique start like "social science" works.',
      ),
    }),
    toCriteria: (degree, ctx) => ({
      ...degree,
      attributes: resolveDegreeAttributes(ctx.catalog, degree.attributes),
    }),
    params: {
      names: ['degreeAttribute'],
      read: p =>
        p.has('degreeAttribute')
          ? { attributes: p.list('degreeAttribute') }
          : undefined,
    },
  }),

  input('deliveryMode', {
    fields: () => ({
      modes: z.array(caseless(DELIVERY_MODES)).min(1).max(12),
    }),
    describe:
      'Keep sections taught In-Person, Online or Hybrid. Asynchronous is different: it describes a meeting with no set time and shows as "Async"; an Online section may still meet live.',
    params: {
      names: ['deliveryMode'],
      read: p =>
        p.has('deliveryMode') ? { modes: p.list('deliveryMode') } : undefined,
    },
  }),

  input('offeringPattern', {
    fields: () => ({
      categories: z
        .array(
          z.union([z.literal(1), z.literal(2), z.literal(3)], {
            error:
              'offering categories are 1 (every year), 2 (every other year) or 3 (occasionally)',
          }),
        )
        .max(3)
        .describe(
          'WPI offering category: 1 = every year, 2 = at least every other year, 3 = occasionally or on demand. Empty with includeUnknown true: only courses with no category.',
        ),
      includeUnknown: z
        .boolean()
        .optional()
        .describe(
          'Also keep courses with no category on record (most graduate courses). Default false.',
        ),
    }),
    refine: s =>
      s.refine(
        o => o.categories.length > 0 || o.includeUnknown === true,
        'give at least one category, or includeUnknown: true for courses with none',
      ),
    describe:
      'The only signal of what a later year will offer: Cat. I courses are likely to run again next year.',
    params: {
      names: ['offeringPattern'],
      read: p => {
        if (!p.has('offeringPattern')) return undefined;
        const values = p.list('offeringPattern');
        // "unknown" alone: only the courses with no category on record.
        return {
          categories: values
            .filter(v => v.toLowerCase() !== 'unknown')
            .map(v => (/^\d+$/.test(v) ? Number(v) : v)),
          includeUnknown:
            values.some(v => v.toLowerCase() === 'unknown') || undefined,
        };
      },
    },
  }),
] as const;
