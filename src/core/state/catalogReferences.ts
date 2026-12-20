import { findCourseById } from '../../types/ScheduleState';
import type { Schedule, SelectedCourse } from '../../types/schedule';
import {
  COMPONENT_KINDS,
  type Course,
  type Department,
  type Section,
  type SectionsByKind,
} from '../../types/types';
import { getAllSections } from '../../utils/courseUtils';
import { logger } from '../../utils/logger';
import { TERM_ORDER } from '../../utils/typeGuards';
import type { CatalogDrift } from './catalogDrift';

const courseLabel = (course: Course): string =>
  `${course.departmentAbbr}${course.number}`;

/**
 * The schedule with each selection pointing at the catalog's own course and
 * section objects. What the catalog no longer has is added to `drift`: a course
 * keeps its saved copy, a section is dropped.
 */
export function resolveSchedule(
  schedule: Schedule,
  departments: Department[],
  drift?: CatalogDrift[],
): Schedule {
  // Before the catalog loads there is nothing to resolve against;
  // setCourseData resolves everything once it arrives.
  if (departments.length === 0) return schedule;

  const report = (kind: CatalogDrift['kind'], label: string) =>
    drift?.push({
      kind,
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      label,
    });

  logger.log(
    `Resolving course references for ${schedule.selectedCourses.length} courses`,
  );

  const selectedCourses = schedule.selectedCourses.map(selectedCourse => {
    const courseId = selectedCourse.course.id;
    const liveCourse = findCourseById(courseId, departments);

    if (!liveCourse) {
      logger.warn(
        `Course ${courseId} not found in catalog, keeping original reference`,
      );
      if (!selectedCourse.course.transient) {
        report('course', courseLabel(selectedCourse.course));
      }
      return selectedCourse;
    }

    const resolveSection = (section: Section | null): Section | null => {
      if (!section) return null;

      if (typeof section.crn !== 'number') {
        logger.warn(
          `Section missing CRN field, cannot resolve for course ${courseId}`,
        );
        return null;
      }

      const allSections = getAllSections(liveCourse);
      const liveSection = allSections.find(
        (s: Section) => s.crn === section.crn,
      );

      if (!liveSection) {
        logger.warn(
          `Section CRN ${section.crn} not found for course ${courseId}, section may no longer exist`,
        );
        report(
          'section',
          `${courseLabel(liveCourse)} ${section.number ?? section.crn}`,
        );
        return null;
      }

      if (
        typeof liveSection.computedTerm !== 'string' ||
        !TERM_ORDER.includes(liveSection.computedTerm)
      ) {
        logger.error(
          `Resolved section CRN ${liveSection.crn} has invalid computedTerm: ${liveSection.computedTerm}`,
        );
      }

      return liveSection;
    };

    const lockedSections =
      selectedCourse.lockedSections instanceof Set
        ? selectedCourse.lockedSections
        : new Set(
            Array.isArray(selectedCourse.lockedSections)
              ? selectedCourse.lockedSections
              : [],
          );

    // Spread the stored course rather than naming each field: an allowlist
    // rebuild silently drops every field it doesn't mention (allowedTerms)
    // and would drop the next one anyone adds.
    // A section that no longer exists in the catalog loses its key
    // rather than becoming an explicit null.
    const selected: SectionsByKind = {};
    for (const kind of COMPONENT_KINDS) {
      const live = resolveSection(selectedCourse.selected[kind] ?? null);
      if (live) selected[kind] = live;
    }

    const resolved: SelectedCourse = {
      ...selectedCourse,
      course: liveCourse,
      selected,
      lockedSections,
    };

    return resolved;
  });
  return { ...schedule, selectedCourses };
}
