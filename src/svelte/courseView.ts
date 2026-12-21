import { getAllSections } from '../utils/courseUtils';
import { seatStatus, type SeatStatus } from '../utils/seats';
import { QUARTER_TERMS, TERM_ORDER } from '../utils/typeGuards';
import { instructorsOf } from '../utils/sectionDisplay';
import type { Course, Section } from '../types/types';

/**
 * Pure per-course view-model construction for the course list, kept out of
 * CourseList.svelte so the component stays render-only: term availability +
 * the (deduped) section badges per term.
 */

const MAX_BADGES = 100;

interface SectionBadge {
  crn: number;
  key: string;
  number: string;
  status: SeatStatus;
  instructors: string[];
}

interface TermInfo {
  term: string;
  status: SeatStatus | 'unavailable';
}

export interface CourseView {
  course: Course;
  hasWarning: boolean;
  terms: TermInfo[];
  sectionsByTerm: Map<string, TermSections>;
}

export interface TermSections {
  term: string;
  badges: SectionBadge[];
  overflow: number;
}

/** Why a term's badge is not simply open; other statuses need no tooltip. */
export const TERM_STATUS_TITLES: Partial<Record<TermInfo['status'], string>> = {
  full: 'All sections full',
  interest:
    'Only an interest list is shown - other sections are not scheduled or are hidden by your filters',
};

// Identity-keyed memo: a CourseView depends only on the Course object, which is
// a `$state.raw` value replaced wholesale on data refresh - so a cache hit means
// the data is unchanged, and refreshed courses are new objects that miss cleanly.
// Saves rebuilding the already-shown rows every time the list grows `displayed`.
const courseViewCache = new WeakMap<Course, CourseView>();

export function buildCourseView(course: Course): CourseView {
  const cached = courseViewCache.get(course);
  if (cached) return cached;

  const allSecs = getAllSections(course);
  const sectionsByTermRaw = new Map<string, Section[]>();
  for (const section of allSecs) {
    const term = section.computedTerm || 'Unknown';
    if (!sectionsByTermRaw.has(term)) sectionsByTermRaw.set(term, []);
    sectionsByTermRaw.get(term)!.push(section);
  }

  const hasWarning = seatStatus(allSecs) === 'full';

  // Quarters always get a badge (greyed when not offered) so rows line up;
  // semester terms only when the course offers them.
  const shownTerms = TERM_ORDER.filter(
    term => QUARTER_TERMS.includes(term) || sectionsByTermRaw.has(term),
  );
  const terms: TermInfo[] = shownTerms.map(term => {
    const secs = sectionsByTermRaw.get(term);
    return {
      term,
      status: secs ? seatStatus(secs) : 'unavailable',
    };
  });

  const sectionsByTerm = new Map<string, TermSections>();
  for (const term of TERM_ORDER) {
    const sections = sectionsByTermRaw.get(term);
    if (!sections) continue;

    // Dedupe sections sharing a number, preferring those that list a professor.
    const byNumber = new Map<string, Section[]>();
    for (const section of sections) {
      if (!byNumber.has(section.number)) byNumber.set(section.number, []);
      byNumber.get(section.number)!.push(section);
    }
    const deduped: Section[] = [];
    byNumber.forEach(group => {
      if (group.length <= 1) {
        deduped.push(...group);
        return;
      }
      const withProf = group.filter(s =>
        s.periods.some(p => p.instructors.length > 0),
      );
      if (withProf.length > 0) deduped.push(...withProf);
      else deduped.push(group[0]);
    });

    const total = deduped.length;
    const display = deduped.slice(0, MAX_BADGES);
    const badges: SectionBadge[] = display.map((section, i) => ({
      key: `${section.number}-${i}`,
      crn: section.crn,
      number: section.number,
      status: seatStatus([section]),
      instructors: instructorsOf(section),
    }));

    sectionsByTerm.set(term, {
      term,
      badges,
      overflow: total > MAX_BADGES ? total - MAX_BADGES : 0,
    });
  }

  const courseView: CourseView = { course, hasWarning, terms, sectionsByTerm };
  courseViewCache.set(course, courseView);
  return courseView;
}
