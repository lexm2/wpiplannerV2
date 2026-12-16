import type { Period, Section } from '../types/types';

/** What every view of a section reads off its periods: who, and when. */

export const NO_INSTRUCTOR = 'Not assigned';

/** Every instructor of the section's periods, each once. */
export function instructorsOf(section: Section): string[] {
  return [...new Set(section.periods.flatMap(period => period.instructors))];
}

/** Async = explicit flag or a 12:00-12:00 placeholder time. */
export function isAsyncPeriod(period: Period): boolean {
  const { isAsync, startTime, endTime } = period;
  return (
    !!isAsync ||
    [startTime, endTime].every(t => t.hours === 12 && t.minutes === 0)
  );
}

/**
 * A section's distinct meetings. A section can meet in several blocks (a lecture
 * plus a 6 AM T/W/R slot, a split MTRF 12:00 and 1:00 pair); every view has to
 * show all of them, and exact duplicates collapse to one row.
 */
export function distinctMeetings(section: Section): Period[] {
  const seen = new Set<string>();
  return section.periods.filter(p => {
    const key = [
      Array.from(p.days).join(''),
      p.startTime.displayTime,
      p.endTime.displayTime,
      p.location,
      p.isAsync ? 'async' : '',
    ].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
