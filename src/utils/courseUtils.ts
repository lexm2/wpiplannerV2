import {
  COMPONENT_KINDS,
  Course,
  Section,
  type SectionsByKind,
} from '../types/types';
import type { SelectedCourse } from '../types/schedule';

/** Flattens the hierarchical lecture structure into a flat array of all sections. */
export function getAllSections(course: Course): Section[] {
  const sections: Section[] = [];

  if (course.lectures) {
    course.lectures.forEach(lectureGroup => {
      sections.push(lectureGroup.section);
      sections.push(...lectureGroup.compatibleDiscussions);
      sections.push(...lectureGroup.compatibleLabs);
    });
  }

  if (course.standaloneLabs) {
    sections.push(...course.standaloneLabs);
  }

  return sections;
}

/**
 * Seat availability for display. The feed reports an over-enrolled section as
 * a negative seatsAvailable, so anything at or below zero reads as full with
 * its real enrollment instead of a negative count.
 */
export function seatsLabel(
  section: Pick<Section, 'seats' | 'seatsAvailable'>,
): string {
  if (section.seatsAvailable > 0) {
    return `${section.seatsAvailable}/${section.seats} available`;
  }
  const enrolled = section.seats - section.seatsAvailable;
  return `Full (${enrolled}/${section.seats} enrolled)`;
}

/**
 * The sections a selection holds, in canonical kind order.
 *
 * Always reach for this rather than Object.values(): a plain object iterates in
 * insertion order, and selections are not always built lecture-first.
 */
export function sectionsOf(selected: SectionsByKind): Section[] {
  return COMPONENT_KINDS.map(kind => selected[kind]).filter(
    (s): s is Section => s != null,
  );
}

/** The sections a course has selected, in canonical kind order. */
export function getSelectedSections(course: SelectedCourse): Section[] {
  return sectionsOf(course.selected);
}

/** Whether any section has been picked for the course. */
export function hasPickedSections(course: SelectedCourse): boolean {
  return sectionsOf(course.selected).length > 0;
}

/**
 * Encodes a selection for export as [courseId, lectureCRN, discussionCRN, labCRN].
 *
 * The tuple order is a wire contract for exported .json files, independent of
 * COMPONENT_KINDS - reordering the kinds must not reorder these positions, and
 * widening the tuple breaks the stride-4 decode in ApplicationState along with
 * every file a user has already saved.
 */
export function encodeCourseSelection(
  course: SelectedCourse,
): [string, string | null, string | null, string | null] {
  return [
    course.course.id,
    course.selected.lecture?.crn?.toString() ?? null,
    course.selected.discussion?.crn?.toString() ?? null,
    course.selected.lab?.crn?.toString() ?? null,
  ];
}

/** Resolves exported CRNs back to section objects from the catalog course. */
export function decodeCourseSelection(
  lectureCRN: string | null,
  discussionCRN: string | null,
  labCRN: string | null,
  course: Course,
): SectionsByKind {
  const lecture = lectureCRN ? findSectionByCRN(course, lectureCRN) : null;
  const discussion = discussionCRN
    ? findSectionByCRN(course, discussionCRN)
    : null;
  const lab = labCRN ? findSectionByCRN(course, labCRN) : null;

  return {
    ...(lecture && { lecture }),
    ...(discussion && { discussion }),
    ...(lab && { lab }),
  };
}

function findSectionByCRN(course: Course, crn: string): Section | null {
  const allSections = getAllSections(course);
  return allSections.find(s => s.crn.toString() === crn) || null;
}

const codeKey = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * A course in `others` that is this course under its other listing: they name
 * each other and run the same sections (same CRNs), so taking both would count
 * one class twice.
 */
export function crossListedTwin(
  course: Course,
  others: readonly Course[],
): Course | undefined {
  if (course.crossListedWith.length === 0) return undefined;
  const listings = new Set(course.crossListedWith.map(codeKey));
  const crns = new Set(getAllSections(course).map(s => s.crn));
  return others.find(
    other =>
      other.id !== course.id &&
      listings.has(codeKey(`${other.departmentAbbr}${other.number}`)) &&
      getAllSections(other).some(s => crns.has(s.crn)),
  );
}

/** The numeric part's first digit: 1-4 undergraduate, 5 and up graduate. */
export function courseLevel(course: Course): number | null {
  const digits = /\d+/.exec(course.number)?.[0];
  return digits ? Number(digits[0]) : null;
}

/**
 * Unique instructor names across all course sections, sorted.
 */
export function getAvailableProfessors(courses: Course[]): string[] {
  const professors = new Set<string>();

  courses.forEach(course => {
    const sections = getAllSections(course);
    sections.forEach(section => {
      section.periods.forEach(period => {
        for (const name of period.instructors) professors.add(name);
      });
    });
  });

  return Array.from(professors).sort();
}
