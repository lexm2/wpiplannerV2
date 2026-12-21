import * as z from 'zod';
import { AcademicTerm } from '../types/schedule';
import { TERM_ORDER, TERMS } from '../utils/typeGuards';
import {
  termDates,
  termsInProgress,
  yearLabel,
  type TermLetter,
} from './calendar';
import type { EndedTermsCriteria } from './endedTermsFilter';
import { notice, type Notice } from './notices';
import { caseless, FallYearSchema } from './schemaHints';
import { input } from './filterAdapter';

const TermSchema = caseless(TERMS).describe(
  'A, B, C, D are the 7-week quarters (A and B in fall, C and D in spring). ' +
    'F and S are full fall and spring semester sections. Matching is exact: ' +
    'A does not match an F section.',
);

const YearSchema = FallYearSchema.describe(
  'Academic year by its fall year: 2026 means 2026-27 (fall 2026 through spring 2027).',
);

/**
 * The criteria that leave out the sections of `ended` terms, and the notice
 * saying so. Searching one year, the term filter does it; searching every
 * year, EndedTermsFilter drops only the current year's.
 */
export function leaveOutEndedTerms(
  year: number | 'all',
  current: number,
  ended: string[],
): { id: string; criteria: unknown; notice: Notice } {
  const left = notice(
    'endedTermsLeftOut',
    `Sections in ${year === 'all' ? `${yearLabel(current)} ` : ''}terms that have ended (${ended.join(', ')}) are left out; pass includeEndedTerms: true to include them.`,
  );
  if (year === 'all') {
    const criteria: EndedTermsCriteria = { year: current, terms: ended };
    return { id: 'endedTerms', criteria, notice: left };
  }
  return {
    id: 'term',
    criteria: {
      terms: TERM_ORDER.filter(t => !ended.includes(t)) as AcademicTerm[],
    },
    notice: left,
  };
}

export const termFilterInputs = [
  input('term', {
    fields: () => ({ terms: z.array(TermSchema).min(1).max(12) }),
    describe:
      'Keep sections in any of these terms. For everything running during A term, ask for ["A", "F"]. Naming a term that has ended keeps its sections.',
    // Terms named are kept even when they have ended, with a word that
    // their sections can no longer be taken.
    toCriteria: (term, ctx) => {
      const dates = termDates(ctx.catalog, ctx.current);
      const named = term.terms.filter(t => ctx.ended.includes(t));
      if (named.length) {
        ctx.notices.push(
          notice(
            'endedTermsListed',
            `${named.map(t => `${t} term ended ${dates?.[t as TermLetter].end ?? ''}`.trim()).join('; ')}: its sections are listed but can no longer be taken.`,
          ),
        );
      }
      // A term already under way: its sections can still be added, late.
      if (ctx.year === ctx.current || ctx.year === 'all') {
        const running = termsInProgress(ctx.catalog, ctx.current).filter(t =>
          (term.terms as string[]).includes(t),
        );
        if (running.length && dates) {
          ctx.notices.push(
            notice(
              'inProgress',
              `${running.map(t => `${t} term is in progress (started ${dates[t].start})`).join('; ')}: adding its sections now is late and may need instructor or registrar approval.`,
            ),
          );
        }
      }
      return term;
    },
    // Sections of ended terms can no longer be taken, so a search without
    // terms leaves them out unless asked. Searching every year, only the
    // current year's are left out (EndedTermsFilter): another year's A is
    // not this year's.
    absent: ctx => {
      if (!ctx.ended.length) return;
      if (!ctx.includeEndedTerms) {
        ctx.excludedEndedTerms = ctx.ended;
        const left = leaveOutEndedTerms(ctx.year, ctx.current, ctx.ended);
        ctx.criteria.set(left.id, left.criteria);
        ctx.notices.push(left.notice);
        return;
      }
      ctx.notices.push(
        notice(
          'endedTermsListed',
          ctx.ended.length === 1
            ? `Term ${ctx.ended[0]} has ended: its sections are listed but can no longer be taken.`
            : `Terms ${ctx.ended.join(', ')} have ended: their sections are listed but can no longer be taken.`,
        ),
      );
    },
    params: {
      names: ['term'],
      read: p =>
        p.has('term')
          ? { terms: p.list('term').map(t => t.toUpperCase()) }
          : undefined,
    },
  }),

  input('academicYear', {
    fields: () => ({
      year: z.preprocess(
        v => (typeof v === 'string' ? v.toLowerCase() : v),
        z.union([YearSchema, z.literal('all')], {
          error: 'year is a fall year as a number (2026 for 2026-27) or "all"',
        }),
      ),
    }),
    describe:
      'Defaults to the current academic year, the only one students can schedule. A year whose schedule is not published yet is refused with a pointer to planning instead. "all" searches every year.',
    // The year is read before any filter (other filters' notices depend on
    // it); here it only becomes the criteria, given or not.
    toCriteria: (_year, ctx) => ({ year: ctx.year }),
    absent: ctx => ctx.criteria.set('academicYear', { year: ctx.year }),
    picksCourses: true,
    params: {
      names: ['year'],
      read: p => {
        const year = p.str('year');
        if (year === undefined) return undefined;
        return { year: /^all$/i.test(year) ? 'all' : p.int('year') };
      },
    },
  }),
] as const;
