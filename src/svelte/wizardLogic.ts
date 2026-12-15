// Pure, DOM-free helpers for the component-selection wizard: course-structure
// and filtering math the component derives from.

import type {
  ComponentKind,
  Course,
  Section,
  Period,
  SectionsByKind,
} from '../types/types';

import type { FilterService } from '../services/filtering/FilterService';
import {
  COURSE_FILTER_IDS,
  sectionFilters,
} from '../services/filtering/sectionFilters';
import { TERM_ORDER, semesterTermLabel } from '../utils/typeGuards';

const TERM_NAMES: Record<string, string> = {
  A: 'A Term (Fall 1)',
  B: 'B Term (Fall 2)',
  C: 'C Term (Spring 1)',
  D: 'D Term (Spring 2)',
};

/** No lectures, only standalone labs. */
export function isLabOnly(course: Course): boolean {
  return !course.lectures?.length && !!course.standaloneLabs?.length;
}

// With a lecture, that lecture's children; without one, every lecture's. A lab
// or discussion open to several lectures is listed under each, so the union
// dedupes by CRN.
function childrenOf(
  course: Course,
  key: 'compatibleDiscussions' | 'compatibleLabs',
  lecture?: Section | null,
): Section[] {
  if (lecture) {
    return (
      course.lectures?.find(lg => lg.section.crn === lecture.crn)?.[key] ?? []
    );
  }
  const all = new Map<number, Section>();
  for (const lg of course.lectures ?? []) {
    for (const s of lg[key]) all.set(s.crn, s);
  }
  return [...all.values()];
}

export function discussionsOf(course: Course, lecture?: Section | null) {
  return childrenOf(course, 'compatibleDiscussions', lecture);
}

export function labsOf(course: Course, lecture?: Section | null) {
  return isLabOnly(course)
    ? (course.standaloneLabs ?? [])
    : childrenOf(course, 'compatibleLabs', lecture);
}

/**
 * Which steps are available for a course, given the currently-selected lecture.
 * Only steps that actually have options are returned.
 */
export function determineAvailableSteps(
  course: Course,
  selectedLecture: Section | null,
): ComponentKind[] {
  if (isLabOnly(course)) return ['lab'];
  if (!course.lectures?.length) return [];

  // Once a lecture is chosen its interest lists no longer count as options.
  const options = (sections: Section[]) =>
    selectedLecture ? sections.filter(s => !s.isInterestList) : sections;
  const steps: ComponentKind[] = ['lecture'];
  if (options(discussionsOf(course, selectedLecture)).length > 0) {
    steps.push('discussion');
  }
  if (options(labsOf(course, selectedLecture)).length > 0) steps.push('lab');
  return steps;
}

/**
 * Sections available for a step, plus how many were hidden by the active schedule
 * filters (for the "N hidden" notice).
 */
export function getOptionsWithFilterInfo(
  course: Course,
  filterService: FilterService | null,
  step: ComponentKind,
  selections: SectionsByKind,
): { filtered: Section[]; totalBeforeFilter: number } {
  let sections: Section[] = [];

  if (step === 'lecture') {
    sections = isLabOnly(course)
      ? (course.standaloneLabs ?? [])
      : (course.lectures ?? []).map(lg => lg.section);
  } else if (step === 'discussion') {
    sections = discussionsOf(course, selections.lecture);
  } else if (step === 'lab') {
    sections = labsOf(course, selections.lecture);
  }

  // Term-filter child components to the selected lecture's term.
  if (step !== 'lecture' && selections.lecture && sections.length > 0) {
    const lectureTerm = selections.lecture.computedTerm;
    sections = sections.filter(s => s.computedTerm === lectureTerm);
  }

  sections = sections.filter(s => !s.isInterestList);
  const totalBeforeFilter = sections.length;

  if (filterService && sections.length > 0) {
    const passing = new Set(
      filterService
        .applyExcluding([course], COURSE_FILTER_IDS)
        .map(fs => fs.section.crn),
    );
    return {
      filtered: sections.filter(s => passing.has(s.crn)),
      totalBeforeFilter,
    };
  }

  return { filtered: sections, totalBeforeFilter };
}

/** Group sections by academic term: quarters A-D, then semesters F, S. */
export function groupSectionsByTerm(
  sections: Section[],
): Array<{ term: string; sections: Section[] }> {
  const grouped = new Map<string, Section[]>();
  for (const section of sections) {
    const term = section.computedTerm || 'Unknown';
    if (!grouped.has(term)) grouped.set(term, []);
    grouped.get(term)!.push(section);
  }

  return Array.from(grouped.entries())
    .sort((a, b) => termRank(a[0]) - termRank(b[0]))
    .map(([term, sections]) => ({ term, sections }));
}

// Unrecognised terms ('Unknown') go last rather than ahead of A.
function termRank(term: string): number {
  const i = TERM_ORDER.indexOf(term);
  return i === -1 ? TERM_ORDER.length : i;
}

export function getTermName(term: string): string {
  return TERM_NAMES[term] || semesterTermLabel(term) || `${term} Term`;
}

/** Async = explicit flag or a 12:00-12:00 placeholder time. */
export function isAsyncPeriod(period: Period | undefined): boolean {
  return Boolean(
    period?.isAsync ||
    (period &&
      period.startTime.hours === 12 &&
      period.startTime.minutes === 0 &&
      period.endTime.hours === 12 &&
      period.endTime.minutes === 0),
  );
}

/**
 * A section's distinct meetings. A section can meet in several blocks (a lecture
 * plus a 6 AM T/W/R slot, a split MTRF 12:00 and 1:00 pair); the card has to
 * show all of them, and exact duplicates collapse to one row.
 */
export function sectionMeetings(section: Section): Period[] {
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

/** Instructors across every meeting, without repeats. */
export function sectionInstructors(section: Section): string[] {
  return [...new Set(section.periods.flatMap(p => p.instructors))];
}

export function getSeatsInfo(section: Section): string {
  return section.seatsAvailable > 0
    ? `${section.seatsAvailable}/${section.seats} seats remaining`
    : `Full (${section.actualWaitlist}/${section.maxWaitlist} waitlist)`;
}

export function getRmpRatingClass(
  rating: string,
): 'excellent' | 'good' | 'poor' {
  const n = parseFloat(rating);
  return n >= 4.0 ? 'excellent' : n >= 3.0 ? 'good' : 'poor';
}

/**
 * Human-readable descriptions of the active filters, for the filter-status banner.
 * RMP ranges are collapsed into one entry; search text is excluded (shown
 * elsewhere). The academic year is listed, with the year, only once the student
 * has moved it off the schedule's own.
 */
export function describeActiveFilters(
  filterService: FilterService | null,
): string[] {
  if (!filterService) return [];

  const descriptions: string[] = [];
  for (const filter of sectionFilters(filterService.getActiveFilters())) {
    if (filter.id === 'rmpRating' && filter.criteria) {
      const c = filter.criteria as {
        minRating?: number;
        maxRating?: number;
        minDifficulty?: number;
        maxDifficulty?: number;
        minWouldTakeAgain?: number;
        maxWouldTakeAgain?: number;
      };
      const parts: string[] = [];
      if ((c.minRating ?? 0) > 0 || (c.maxRating ?? 5) < 5) {
        parts.push(
          `${(c.minRating ?? 0).toFixed(1)}-${(c.maxRating ?? 5).toFixed(1)} rating`,
        );
      }
      if ((c.minDifficulty ?? 0) > 0 || (c.maxDifficulty ?? 5) < 5) {
        parts.push(
          `${(c.minDifficulty ?? 0).toFixed(1)}-${(c.maxDifficulty ?? 5).toFixed(1)} difficulty`,
        );
      }
      if (
        (c.minWouldTakeAgain ?? 0) > 0 ||
        (c.maxWouldTakeAgain ?? 100) < 100
      ) {
        parts.push(
          `${c.minWouldTakeAgain ?? 0}-${c.maxWouldTakeAgain ?? 100}% retake`,
        );
      }
      if (parts.length > 0) descriptions.push(`RMP: ${parts.join(' • ')}`);
    } else {
      descriptions.push(filter.name);
    }
  }
  return descriptions;
}

/**
 * A course published for another academic year than the active schedule's can't
 * be placed on that schedule's grid, whatever the filters currently show.
 */
export function getScheduleYearMismatch(
  course: Course,
  scheduleYear: number | undefined,
): { courseYear: number; scheduleYear: number } | null {
  if (!course.academicYear || typeof scheduleYear !== 'number') return null;
  return course.academicYear !== scheduleYear
    ? { courseYear: course.academicYear, scheduleYear }
    : null;
}
