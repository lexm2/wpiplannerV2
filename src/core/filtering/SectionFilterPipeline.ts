import type * as z from 'zod';
import type { Course, Section, LectureGroup } from '../../types/types';
import { SectionType } from '../../types/types';
import type { FilterableSection } from '../../types/filterableUnit';
import { noteCourseCopy } from '../../utils/search/vocabulary';

export interface SectionBasedFilter {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly priority: number;
  /**
   * The criteria the filter takes (src/types/filters.ts). Criteria are
   * checked against it before the filter runs, and the course API offers
   * it as the filter's input, so a filter added to the registry needs no
   * API change.
   */
  readonly criteria: z.ZodObject;
  apply(sections: FilterableSection[], criteria: unknown): FilterableSection[];
  getDisplayValue(criteria: unknown): string;
}

/** Whether `criteria` is what `filter` takes. */
export function acceptsCriteria(
  filter: SectionBasedFilter,
  criteria: unknown,
): boolean {
  return filter.criteria.safeParse(criteria).success;
}

export function flattenCoursesToSections(
  courses: Course[],
): FilterableSection[] {
  const sections: FilterableSection[] = [];

  for (const course of courses) {
    if (course.lectures && course.lectures.length > 0) {
      for (const lectureGroup of course.lectures) {
        sections.push({
          course,
          section: lectureGroup.section,
          lectureGroup,
          sectionType: SectionType.LECTURE,
        });

        for (const discussion of lectureGroup.compatibleDiscussions) {
          sections.push({
            course,
            section: discussion,
            lectureGroup,
            sectionType: SectionType.DISCUSSION,
          });
        }

        for (const lab of lectureGroup.compatibleLabs) {
          sections.push({
            course,
            section: lab,
            lectureGroup,
            sectionType: SectionType.LAB,
          });
        }
      }
    }

    if (course.standaloneLabs && course.standaloneLabs.length > 0) {
      for (const lab of course.standaloneLabs) {
        sections.push({
          course,
          section: lab,
          sectionType: SectionType.STANDALONE_LAB,
        });
      }
    }
  }

  return sections;
}

export function reconstructCourses(kept: FilterableSection[]): Course[] {
  // Groups are matched by identity, because cross-listed courses share CRNs and
  // a lab can sit in several groups.
  const byCourse = new Map<
    Course,
    { groups: Map<LectureGroup, Set<Section>>; labs: Set<Section> }
  >();
  for (const fs of kept) {
    let entry = byCourse.get(fs.course);
    if (!entry) {
      entry = { groups: new Map(), labs: new Set() };
      byCourse.set(fs.course, entry);
    }
    if (fs.lectureGroup) {
      let sections = entry.groups.get(fs.lectureGroup);
      if (!sections) {
        sections = new Set();
        entry.groups.set(fs.lectureGroup, sections);
      }
      sections.add(fs.section);
    } else {
      entry.labs.add(fs.section);
    }
  }

  const courses: Course[] = [];
  for (const [course, { groups, labs }] of byCourse) {
    const lectures = (course.lectures ?? []).flatMap((lg): LectureGroup[] => {
      const keptSections = groups.get(lg);
      if (!keptSections?.has(lg.section)) return [];
      const compatibleDiscussions = lg.compatibleDiscussions.filter(s =>
        keptSections.has(s),
      );
      const compatibleLabs = lg.compatibleLabs.filter(s => keptSections.has(s));
      if (
        (lg.compatibleDiscussions.length > 0 &&
          compatibleDiscussions.length === 0) ||
        (lg.compatibleLabs.length > 0 && compatibleLabs.length === 0)
      ) {
        return [];
      }
      return [{ section: lg.section, compatibleDiscussions, compatibleLabs }];
    });
    const standaloneLabs = (course.standaloneLabs ?? []).filter(s =>
      labs.has(s),
    );
    if (lectures.length === 0 && standaloneLabs.length === 0) continue;

    const copy: Course = {
      ...course,
      lectures: lectures.length > 0 ? lectures : undefined,
      standaloneLabs: standaloneLabs.length > 0 ? standaloneLabs : undefined,
    };
    noteCourseCopy(copy, course);
    courses.push(copy);
  }
  return courses;
}

/**
 * Runs the filters in priority order, lowest first; filters of equal priority
 * keep their given order. Entries whose criteria the filter does not accept are
 * skipped.
 */
export function applyFilters(
  sections: FilterableSection[],
  active: readonly { filter: SectionBasedFilter; criteria: unknown }[],
): FilterableSection[] {
  return active
    .filter(({ filter, criteria }) => acceptsCriteria(filter, criteria))
    .sort((a, b) => a.filter.priority - b.filter.priority)
    .reduce(
      (current, { filter, criteria }) => filter.apply(current, criteria),
      sections,
    );
}
