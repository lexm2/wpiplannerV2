/**
 * The courses of a Workday record as planner schedules: one for each academic
 * year the catalog covers. Workday's export names each course's term but not
 * its section, so a course arrives limited to that term, with sections chosen
 * only where the term leaves a single possibility.
 */
import type { AppliedCourse, StudentRecord } from '../../types/degree';
import { AcademicTerm, type SelectedCourse } from '../../types/schedule';
import type {
  Course,
  Department,
  Section,
  SectionsByKind,
} from '../../types/types';
import { hasPickedSections } from '../../utils/courseUtils';
import { termName } from '../../utils/typeGuards';
import { academicYearForPeriod, findCatalogCourse } from './catalogLookup';

export interface WorkdayYear {
  /** The fall the academic year starts in. */
  year: number;
  courses: SelectedCourse[];
  /** Codes the catalog doesn't have that year, as Workday prints them. */
  missing: string[];
}

const real = (sections: Section[]): Section[] =>
  sections.filter(s => !s.isInterestList);

/** The term as sections name it: a semester-long course has no letter. */
function termOf(period: AppliedCourse['period']): string | null {
  if (!period) return null;
  return (
    period.term ?? (period.season === 'Fall' ? AcademicTerm.F : AcademicTerm.S)
  );
}

function termsOffered(course: Course): Set<string> {
  return new Set(
    real([
      ...(course.lectures ?? []).map(g => g.section),
      ...(course.standaloneLabs ?? []),
    ]).map(s => s.computedTerm),
  );
}

/** The course's sections in the term when there is only one way to take it. */
function onlySections(course: Course, term: string): SectionsByKind {
  const inTerm = (s: Section): boolean => String(s.computedTerm) === term;
  const lectures = (course.lectures ?? []).filter(
    g => !g.section.isInterestList && inTerm(g.section),
  );
  if (!course.lectures?.length) {
    const labs = real(course.standaloneLabs ?? []).filter(inTerm);
    return labs.length === 1 ? { lab: labs[0] } : {};
  }
  if (lectures.length !== 1) return {};
  const [{ section, compatibleDiscussions, compatibleLabs }] = lectures;
  const discussions = real(compatibleDiscussions);
  const labs = real(compatibleLabs);
  // Half a choice would read as a made one, and Auto-Schedule would skip it.
  if (discussions.length > 1 || labs.length > 1) return {};
  return {
    lecture: section,
    ...(discussions[0] && { discussion: discussions[0] }),
    ...(labs[0] && { lab: labs[0] }),
  };
}

export function workdayYears(
  record: StudentRecord,
  departments: Department[],
): WorkdayYear[] {
  const covered = new Set(
    departments.flatMap(d => d.courses.map(c => c.academicYear)),
  );
  const years = new Map<
    number,
    Map<string, { course: Course; terms: string[] }>
  >();
  const missing = new Map<number, string[]>();
  for (const applied of record.courses) {
    if (applied.isTransfer) continue;
    const year = academicYearForPeriod(applied.period);
    if (year === null || !covered.has(year)) continue;
    if (!years.has(year)) {
      years.set(year, new Map());
      missing.set(year, []);
    }
    const course = findCatalogCourse(applied.code, year, departments, {
      fallbackToNewest: false,
    });
    if (!course) {
      missing.get(year)!.push(applied.code);
      continue;
    }
    const found = years.get(year)!;
    const terms = found.get(course.id)?.terms ?? [];
    const term = termOf(applied.period);
    if (term && !terms.includes(term) && termsOffered(course).has(term))
      terms.push(term);
    found.set(course.id, { course, terms });
  }
  return [...years]
    .sort(([a], [b]) => a - b)
    .map(([year, found]) => ({
      year,
      courses: [...found.values()].map(({ course, terms }) => ({
        course,
        selected: terms.length === 1 ? onlySections(course, terms[0]) : {},
        isRequired: false,
        lockedSections: new Set<string>(),
        ...(terms.length && { allowedTerms: terms }),
      })),
      missing: missing.get(year)!,
    }));
}

/** The courses that still need their sections chosen, each with its term. */
export const unpicked = (courses: SelectedCourse[]): string[] =>
  courses
    .filter(sc => !hasPickedSections(sc))
    .map(({ course, allowedTerms }) => {
      const code = `${course.departmentAbbr} ${course.number}`;
      return allowedTerms?.length
        ? `${code} (${allowedTerms.map(t => termName(t)).join(' or ')})`
        : code;
    });
