import type { Course, Section, SectionsByKind } from '../../types/types';
import type { SelectedCourse, WeeklyTimeSlot } from '../../types/schedule';
import { AcademicTerm } from '../../types/schedule';
import type { SectionCandidate } from '../../types/scheduling';
import {
  sectionToMask,
  masksConflict,
  weeklySlotToMask,
} from '../../core/scheduling/BitMaskEngine';
import type { FilterService } from '../filtering/FilterService';
import { COURSE_FILTER_IDS } from '../filtering/sectionFilters';
import type { ConflictCriteria } from '../../types/filters';
import { getSelectedSections } from '../../utils/courseUtils';
import { sectionToWeeklySlots, termsCovered } from '../../utils/timeSlotUtils';
import { instructorsOf } from '../../core/filtering/filters/RMPRatingFilter';

export interface ScheduleResult {
  course: Course;
  combination: SectionsByKind;
}

interface CourseTypeInfo {
  hasLectures: boolean;
  hasDiscussions: boolean;
  hasLabs: boolean;
  isStandaloneLab: boolean;
}

/**
 * Filters the auto-scheduler ignores. Conflicts are checked against the
 * blocked masks instead (see getBlockedMasksByTerm), so the conflict filter's
 * stale snapshot is skipped.
 */
export const NON_SECTION_FILTER_IDS = ['periodConflict', ...COURSE_FILTER_IDS];

/**
 * Busy time per quarter. A semester slot always blocks both of its quarters:
 * the scheduler books per quarter, whatever the course-list toggle says.
 */
export function blockedMasksByTerm(
  slots: readonly WeeklyTimeSlot[],
): Map<string, bigint> {
  const masks = new Map<string, bigint>();
  for (const slot of slots) {
    const mask = weeklySlotToMask(slot);
    if (mask === 0n) continue;
    for (const term of termsCovered(slot.term, true)) {
      masks.set(term, (masks.get(term) || 0n) | mask);
    }
  }
  return masks;
}

export interface MaskedCandidate {
  combination: SectionsByKind;
  mask: bigint;
  term: string;
  /**
   * Best rating among the instructors of the lecture (the lab when there is
   * no lecture); null when none has enough ratings. Set only when the
   * schedules are being ranked by instructor rating.
   */
  rating?: number | null;
}

/** Where instructor ratings come from: the Rate My Professor service. */
export interface RatingSource {
  getRatings(name: string): { rating: number; numRatings: number } | null;
}

/** Fewer ratings than this say too little about an instructor. */
const MIN_RATINGS = 3;

/**
 * Generates conflict-free schedules using bitmask optimization.
 * Conflict check: (mask1 & mask2) !== 0n - O(1)
 */
export class AutoScheduler {
  constructor(private filterService: FilterService) {}

  /**
   * Time that is already taken, per quarter: the conflict filter's blocked
   * slots, plus the chosen sections of `fixedCourses` (courses locked in the
   * auto-schedule intro), which block whether or not the filter is on.
   *
   * The filter's own `selectedCourses` is deliberately ignored: it is a
   * snapshot from when "avoid conflicts" was switched on, and it holds the
   * old sections of the very courses being rescheduled. The sections that
   * stay put are exactly the fixed ones.
   */
  getBlockedMasksByTerm(
    fixedCourses: SelectedCourse[] = [],
    calendarSlots: WeeklyTimeSlot[] = [],
  ): Map<string, bigint> {
    const criteria = this.filterService
      .getActiveFilters()
      .find(f => f.id === 'periodConflict')?.criteria;
    const blockedSlots =
      (criteria as ConflictCriteria | undefined)?.blockedSlots ?? [];

    return blockedMasksByTerm([
      ...blockedSlots,
      ...calendarSlots,
      ...fixedCourses.flatMap(sc =>
        getSelectedSections(sc).flatMap(s => sectionToWeeklySlots(s)),
      ),
    ]);
  }

  getMaskedCandidates(
    selectedCourse: SelectedCourse,
    blockedMasksByTerm: Map<string, bigint>,
    ratings?: RatingSource,
  ): MaskedCandidate[] {
    const course = selectedCourse.course;
    const candidates: MaskedCandidate[] = [];
    const typeInfo = this.detectCourseTypes(course);

    const allowedTerms = selectedCourse.allowedTerms;
    const passingCrns = this.getPassingCrns(course);

    if (typeInfo.isStandaloneLab) {
      const labs = course.standaloneLabs || [];

      for (const lab of labs) {
        if (allowedTerms && !allowedTerms.includes(lab.computedTerm)) continue;
        const mask = this.validSectionMask(
          lab,
          blockedMasksByTerm,
          passingCrns,
        );
        if (mask === null) continue;

        const candidate: MaskedCandidate = {
          combination: { lab },
          mask,
          term: lab.computedTerm,
          ...(ratings && { rating: this.bestRating(lab, ratings) }),
        };

        candidates.push(candidate);
      }

      return candidates;
    }

    if (!course.lectures || course.lectures.length === 0) {
      return candidates;
    }

    for (const lectureGroup of course.lectures) {
      const lecture = lectureGroup.section;
      if (allowedTerms && !allowedTerms.includes(lecture.computedTerm))
        continue;
      const lectureMask = this.validSectionMask(
        lecture,
        blockedMasksByTerm,
        passingCrns,
      );
      if (lectureMask === null) continue;
      const rating = ratings && this.bestRating(lecture, ratings);

      const discussionCandidates: SectionCandidate[] = [];
      if (typeInfo.hasDiscussions) {
        const discussions = lectureGroup.compatibleDiscussions || [];

        for (const d of discussions) {
          if (d.computedTerm !== lecture.computedTerm) continue;
          const mask = this.validSectionMask(
            d,
            blockedMasksByTerm,
            passingCrns,
          );
          if (mask === null) continue;
          if (masksConflict(lectureMask, mask)) continue;
          discussionCandidates.push({ section: d, mask });
        }
      } else {
        discussionCandidates.push({ section: null, mask: 0n });
      }

      const labCandidates: SectionCandidate[] = [];
      if (typeInfo.hasLabs) {
        const labs = lectureGroup.compatibleLabs || [];

        for (const l of labs) {
          if (l.computedTerm !== lecture.computedTerm) continue;
          const mask = this.validSectionMask(
            l,
            blockedMasksByTerm,
            passingCrns,
          );
          if (mask === null) continue;
          if (masksConflict(lectureMask, mask)) continue;
          labCandidates.push({ section: l, mask });
        }
      } else {
        labCandidates.push({ section: null, mask: 0n });
      }

      if (discussionCandidates.length === 0 || labCandidates.length === 0)
        continue;

      for (const disc of discussionCandidates) {
        for (const lab of labCandidates) {
          if (disc.section && lab.section && masksConflict(disc.mask, lab.mask))
            continue;

          const combinedMask = lectureMask | disc.mask | lab.mask;
          const candidate: MaskedCandidate = {
            combination: {
              lecture,
              ...(disc.section && { discussion: disc.section }),
              ...(lab.section && { lab: lab.section }),
            },
            mask: combinedMask,
            term: lecture.computedTerm,
            ...(ratings && { rating }),
          };

          candidates.push(candidate);
        }
      }
    }

    return candidates;
  }

  private bestRating(section: Section, ratings: RatingSource): number | null {
    let best: number | null = null;
    for (const name of instructorsOf(section)) {
      const r = ratings.getRatings(name);
      if (!r || r.numRatings < MIN_RATINGS) continue;
      if (best === null || r.rating > best) best = r.rating;
    }
    return best;
  }

  /** The section's mask, or null when it can't be scheduled. */
  private validSectionMask(
    section: Section,
    blockedMasksByTerm: Map<string, bigint>,
    passingCrns: Set<number>,
  ): bigint | null {
    if (!this.hasValidTimeSlot(section)) return null;

    // Check blocked time conflict using bitmask - O(1)
    const sectionMask = sectionToMask(section);
    let blockedMask: bigint;
    if (section.computedTerm === AcademicTerm.F) {
      blockedMask =
        (blockedMasksByTerm.get('A') || 0n) |
        (blockedMasksByTerm.get('B') || 0n);
    } else if (section.computedTerm === AcademicTerm.S) {
      blockedMask =
        (blockedMasksByTerm.get('C') || 0n) |
        (blockedMasksByTerm.get('D') || 0n);
    } else {
      blockedMask = blockedMasksByTerm.get(section.computedTerm) || 0n;
    }
    if (masksConflict(sectionMask, blockedMask)) return null;

    return passingCrns.has(section.crn) ? sectionMask : null;
  }

  private detectCourseTypes(course: Course): CourseTypeInfo {
    let hasLectures = false;
    let hasDiscussions = false;
    let hasLabs = false;

    if (course.lectures && course.lectures.length > 0) {
      hasLectures = true;

      for (const lectureGroup of course.lectures) {
        if (lectureGroup.compatibleDiscussions?.length) hasDiscussions = true;
        if (lectureGroup.compatibleLabs?.length) hasLabs = true;
      }
    }

    const isStandaloneLab = !hasLectures && !!course.standaloneLabs?.length;
    if (isStandaloneLab) hasLabs = true;

    return { hasLectures, hasDiscussions, hasLabs, isStandaloneLab };
  }

  private hasValidTimeSlot(section: Section): boolean {
    if (!section.periods?.length) return false;

    return section.periods.some(period => {
      // Async periods are always valid (no time slot needed)
      if (period.isAsync) return true;

      const hasTime =
        period.startTime.hours !== period.endTime.hours ||
        period.startTime.minutes !== period.endTime.minutes;
      const hasDays = period.days?.size > 0;
      return hasTime && hasDays;
    });
  }

  /** CRNs of the course's sections that pass the section-level filters. */
  private getPassingCrns(course: Course): Set<number> {
    const filteredSections = this.filterService.applyExcluding(
      [course],
      NON_SECTION_FILTER_IDS,
    );
    return new Set(filteredSections.map(fs => fs.section.crn));
  }
}
