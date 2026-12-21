import * as z from 'zod';
import { input } from './filterAdapter';

const RMP_BOUNDS = [
  'minRating',
  'maxRating',
  'minDifficulty',
  'maxDifficulty',
  'minWouldTakeAgain',
  'maxWouldTakeAgain',
  'minNumRatings',
] as const;

export const sectionFilterInputs = [
  input('availability', {
    fields: () => ({
      availableOnly: z
        .boolean()
        .default(false)
        .describe(
          'Keep only sections with an open seat; labs and discussions too, so a lecture whose labs are all full is dropped.',
        ),
      minAvailable: z
        .number()
        .int()
        .positive()
        .optional()
        .describe('Keep only sections with at least this many open seats.'),
      maxWaitlisted: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe(
          'Keep only sections with at most this many students waitlisted; 0 for no waitlist.',
        ),
    }),
    params: {
      names: ['availableOnly', 'minAvailable', 'maxWaitlisted'],
      read: p =>
        p.has('availableOnly') ||
        p.has('minAvailable') ||
        p.has('maxWaitlisted')
          ? {
              availableOnly: p.bool('availableOnly'),
              minAvailable: p.int('minAvailable'),
              maxWaitlisted: p.int('maxWaitlisted'),
            }
          : undefined,
    },
  }),

  input('rmpRating', {
    fields: () => ({
      minRating: z.number().min(0).max(5).optional(),
      maxRating: z.number().min(0).max(5).optional(),
      minDifficulty: z.number().min(0).max(5).optional(),
      maxDifficulty: z.number().min(0).max(5).optional(),
      minWouldTakeAgain: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe('Percent of raters who would take the instructor again.'),
      maxWouldTakeAgain: z.number().min(0).max(100).optional(),
      minNumRatings: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe(
          'Ignore averages resting on fewer ratings (treated as no data). Pair it with minRating: a 5.0 from one review passes minRating 4 on its own; minNumRatings 5 keeps averages that mean something.',
        ),
      includeWithoutData: z
        .boolean()
        .optional()
        .describe(
          'Keep lectures whose instructors have no Rate My Professor data. DEFAULT: false when any bound above is given (so minRating 4 means rated 4+), true otherwise.',
        ),
    }),
    refine: s =>
      s.superRefine((r, ctx) => {
        for (const [min, max] of [
          ['minRating', 'maxRating'],
          ['minDifficulty', 'maxDifficulty'],
          ['minWouldTakeAgain', 'maxWouldTakeAgain'],
        ] as const) {
          const lo = r[min];
          const hi = r[max];
          if (lo !== undefined && hi !== undefined && lo > hi) {
            ctx.addIssue({
              code: 'custom',
              path: [max],
              message: `${max} must be at least ${min}`,
            });
          }
        }
      }),
    describe:
      "Rate My Professor bounds on 0-5 scales (difficulty: 5 is hardest), judged on the lecture's instructors; a lecture passes when any of them does. Averages on few ratings are noisy: add minNumRatings.",
    toCriteria: rmp => ({
      ...rmp,
      includeWithoutData:
        rmp.includeWithoutData ?? !RMP_BOUNDS.some(k => rmp[k] !== undefined),
    }),
    params: {
      names: [...RMP_BOUNDS, 'includeWithoutData'],
      read: p =>
        RMP_BOUNDS.some(k => p.has(k)) || p.has('includeWithoutData')
          ? {
              ...Object.fromEntries(
                RMP_BOUNDS.map(k => [
                  k,
                  k === 'minNumRatings' ? p.int(k) : p.num(k),
                ]),
              ),
              includeWithoutData: p.bool('includeWithoutData'),
            }
          : undefined,
    },
  }),
] as const;
