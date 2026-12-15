import type { WorkdaySection } from '../types/workdayTypes.js';

/**
 * Whether a Workday row is a section the planner lists. Drops preliminary
 * cancellations, offerings outside the recognized academic periods (any year,
 * e.g. "2025 Fall A Term", "2026 Spring C Term", "2026 Fall Semester"),
 * interest lists that are not lectures, and renamed cancellations.
 */
export function isListedRow(ws: WorkdaySection): boolean {
  if (ws.Section_Status === 'Canceled: Preliminary') return false;
  if (
    !/^\d{4} (Fall [AB] Term|Spring [CD] Term|Fall Semester|Spring Semester)$/.test(
      ws.Offering_Period,
    )
  ) {
    return false;
  }
  if (
    ws.Course_Section.includes('Interest List') &&
    ws.Instructional_Format !== 'Lecture'
  ) {
    return false;
  }
  return !isCanceledSection(ws.Course_Section);
}

/**
 * Sections Workday has canceled by renaming them rather than by status:
 * "X Cancel - 03/17/2026 - ...", "X-Cancel-Draft ...", "X-Canceled-...".
 */
function isCanceledSection(courseSectionFull: string): boolean {
  return /\bX[\s-]+Cancel(l?ed)?\b/i.test(courseSectionFull);
}
