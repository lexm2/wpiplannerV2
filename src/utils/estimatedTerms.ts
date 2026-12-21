import type { Quarter } from './typeGuards';

/**
 * About when a quarter runs in a year WPI has not published dates for, as
 * YYYY-MM-DD. `fallYear` is the academic year's first: 2027 for 2027-28.
 */
export function estimatedQuarter(
  quarter: Quarter,
  fallYear: number,
): { startDate: string; endDate: string } {
  const spring = fallYear + 1;
  const [startDate, endDate] = {
    A: [`${fallYear}-08-21`, `${fallYear}-10-10`],
    B: [`${fallYear}-10-20`, `${fallYear}-12-12`],
    C: [`${spring}-01-14`, `${spring}-03-06`],
    D: [`${spring}-03-16`, `${spring}-05-06`],
  }[quarter];
  return { startDate, endDate };
}
