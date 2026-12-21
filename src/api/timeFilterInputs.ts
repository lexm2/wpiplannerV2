import * as z from 'zod';
import type { TimesFilterCriteria, TimeWindow } from '../types/filters';
import { DayOfWeek } from '../types/types';
import { TimeUtils } from '../utils/timeUtils';
import { canonicalWindows } from '../utils/timeWindows';
import { yearLabel } from './calendar';
import { ClockSchema, EndClockSchema, clockMinutes, clockText } from './clock';
import { blockedSlotsForCrns, MAX_CRNS } from './conflicts';
import { ApiError, echo, listSome } from './errors';
import { notice } from './notices';
import { DaySchema } from './schemaHints';
import { input } from './filterAdapter';

/** Time windows a times filter takes: a few bands on each of seven days. */
const MAX_WINDOWS = 70;
interface TimesInput {
  windows?: TimeWindow[];
  earliestStart?: string;
  latestEnd?: string;
  days?: DayOfWeek[];
}

/**
 * The times filter's windows: those given, and the shorthand's band on
 * each of its days (every day by default).
 */
function timeWindows(times: TimesInput): TimeWindow[] {
  const windows = [...(times.windows ?? [])];
  if (times.earliestStart || times.latestEnd || times.days) {
    const startMin = times.earliestStart
      ? clockMinutes(times.earliestStart)
      : 0;
    const endMin = times.latestEnd ? clockMinutes(times.latestEnd) : 1440;
    if (endMin <= startMin) {
      throw new ApiError(
        times.earliestStart
          ? 'latestEnd must be after earliestStart.'
          : `latestEnd "${times.latestEnd}" leaves no time in the day; give a later time ("12:00"), or "24:00" for the end of the day.`,
      );
    }
    for (const day of times.days ?? TimeUtils.DAYS_ORDER) {
      windows.push({ day, startMin, endMin });
    }
  }
  return canonicalWindows(windows);
}

/** "Avoiding T,R 13:00-17:00", the windows as the filter reads them. */
function describeTimes(times: TimesFilterCriteria): string {
  const bands = new Map<string, DayOfWeek[]>();
  for (const w of times.windows) {
    const band = `${clockText(w.startMin)}-${clockText(w.endMin)}`;
    bands.set(band, [...(bands.get(band) ?? []), w.day]);
  }
  const text = [...bands]
    .map(([band, days]) => {
      const which =
        days.length === TimeUtils.DAYS_ORDER.length
          ? 'every day'
          : days.join(',');
      return band === '00:00-24:00' ? `all of ${which}` : `${which} ${band}`;
    })
    .join('; ');
  const async =
    times.includeAsync || times.mode === 'avoid'
      ? ', sections with no set time kept'
      : '';
  return times.mode === 'avoid'
    ? `Times read as: avoiding ${text}${async}.`
    : `Times read as: only within ${text}${async}.`;
}

export const timeFilterInputs = [
  input('times', {
    fields: obj => ({
      mode: z
        .enum(['only', 'avoid'])
        .default('only')
        .describe(
          'Default "only": every meeting of a section must fall inside the times. "avoid": drop sections with any meeting overlapping them. ' +
            'Labs and discussions are judged too: a lecture whose labs (or discussions) all fail is dropped, and the response says so.',
        ),
      earliestStart: ClockSchema.optional().describe(
        'Shorthand, on `days` (default every day). "only": meetings start at or after this ("17:00" for evening classes). "avoid": the start of the band to avoid.',
      ),
      latestEnd: EndClockSchema.optional().describe(
        'Shorthand, on `days` (default every day). "only": meetings end by this ("12:00"). "avoid": the end of the band to avoid.',
      ),
      days: z
        .array(DaySchema)
        .min(1)
        .optional()
        .describe(
          'The days the earliestStart/latestEnd band applies to; default every day, so avoid 13:00-17:00 without days clears every weekday. ' +
            'To avoid a Tue/Thu shift only: {mode: "avoid", days: ["T", "R"], earliestStart: "13:00", latestEnd: "17:00"}. ' +
            'To keep all of Friday free: {mode: "avoid", days: ["F"]}. With "only", a day not listed has no allowed time, so sections meeting on it are dropped.',
        ),
      windows: z
        .array(
          obj({
            day: DaySchema.describe(
              'M, T, W, R (Thursday), F, S (Saturday) or U (Sunday)',
            ),
            startMin: z
              .number()
              .int()
              .min(0)
              .max(1440)
              .describe(
                'Window start in minutes after midnight: 10:00 AM is 600.',
              ),
            endMin: z
              .number()
              .int()
              .min(0)
              .max(1440)
              .describe(
                'Window end in minutes after midnight, exclusive: 1:00 PM is 780.',
              ),
          }),
        )
        .max(MAX_WINDOWS)
        .min(
          1,
          'give at least one window; to bound start and end times on every day, use earliestStart/latestEnd instead',
        )
        .refine(
          ws => ws.every(w => w.startMin < w.endMin),
          'each window must end after it starts',
        )
        .optional()
        .describe(
          'Weekly time windows, one per day and band, each weekday its own entry. With the shorthand too, both apply (their union).',
        ),
      includeAsync: z
        .boolean()
        .optional()
        .describe(
          'Mode "only": also keep sections with no scheduled meetings (async, TBD): "evening or online" is earliestStart "17:00" with includeAsync true. Default false. Mode "avoid" always keeps them: they meet at no time to avoid.',
        ),
    }),
    refine: s =>
      s.refine(
        t => !!(t.windows || t.earliestStart || t.latestEnd || t.days),
        'give windows, or earliestStart/latestEnd (and optionally days)',
      ),
    describe:
      'When sections, their labs and their discussions meet: the earliestStart/latestEnd band on `days` (default every day), windows for particular bands, or both. The response echoes the times as read.',
    toCriteria: (times, ctx) => {
      const { earliestStart, latestEnd, days, ...rest } = times;
      const criteria = {
        ...rest,
        windows: timeWindows({ ...times, earliestStart, latestEnd, days }),
      };
      ctx.notices.push(notice('timesRead', describeTimes(criteria)));
      return criteria;
    },
    params: {
      names: ['times', 'earliestStart', 'latestEnd', 'days', 'includeAsync'],
      read: p => {
        let times = p.has('times')
          ? p.json('times', '{"mode":"avoid","earliestStart":"13:00"}')
          : undefined;
        if (
          p.has('earliestStart') ||
          p.has('latestEnd') ||
          p.has('days') ||
          p.has('includeAsync')
        ) {
          times = {
            ...(times as object | undefined),
            earliestStart: p.str('earliestStart'),
            latestEnd: p.str('latestEnd'),
            days: p.has('days')
              ? p.list('days').map(d => d.toUpperCase())
              : undefined,
            includeAsync: p.bool('includeAsync'),
          };
        }
        return times;
      },
    },
  }),

  input('periodConflict', {
    fields: () => ({
      crns: z
        .array(z.number().int().positive())
        .min(1)
        .max(MAX_CRNS)
        .describe(
          "CRNs of sections the student already has; sections that clash with any of them are dropped, labs and discussions included. A semester section clashes with both of its quarters' sections.",
        ),
      semesterSpansQuarters: z
        .boolean()
        .optional()
        .describe(
          'Default true: an F section conflicts with A and B, S with C and D. False compares terms exactly.',
        ),
    }),
    // toCriteria derives the first two from the CRNs.
    omit: [
      'avoidConflicts',
      'blockedSlots',
      // The app's calendar import; a search has no calendar to avoid.
      'avoidCalendarEvents',
    ],
    toCriteria: ({ crns, ...rest }, ctx) => {
      const { slots, otherYear } = blockedSlotsForCrns(
        ctx.catalog,
        crns,
        ctx.year,
      );
      if (otherYear.length) {
        ctx.notices.push(
          notice(
            'conflictYears',
            `filters.periodConflict ignores CRN ${listSome(otherYear)}: not ${yearLabel(ctx.year as number)} sections, so they cannot clash with the ones searched.`,
          ),
        );
      } else if (ctx.year === 'all') {
        ctx.notices.push(
          notice(
            'conflictYears',
            'filters.periodConflict compares weekdays and terms, not years: with academicYear "all", other years\' sections are compared with these CRNs too.',
          ),
        );
      }
      return { ...rest, avoidConflicts: true, blockedSlots: slots };
    },
    params: {
      names: ['avoidCrns', 'semesterSpansQuarters'],
      read: p => {
        p.needs('semesterSpansQuarters', 'avoidCrns');
        if (!p.has('avoidCrns')) return undefined;
        return {
          crns: p
            .list('avoidCrns')
            .map(v =>
              /^\d+$/.test(v)
                ? Number(v)
                : p.fail(`avoidCrns takes CRNs in digits, got "${echo(v)}".`),
            ),
          semesterSpansQuarters: p.bool('semesterSpansQuarters'),
        };
      },
    },
  }),
] as const;
