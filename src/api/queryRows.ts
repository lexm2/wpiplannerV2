import type { Course, Section } from '../types/types';
import { currentAcademicYear, type Catalog } from './catalog';
import { isUnpublished, termDates, type TermLetter } from './calendar';
import { picksCoursesOnly } from './filterInputs';
import {
  byTerm,
  primarySections,
  seatTotals,
  toCourseSummary,
  toSectionBrief,
  type SectionBrief,
} from './serialize';
import {
  type CourseQuery,
  type CourseRow,
  type SearchTotals,
  type TermTotals,
  type CompanionBrief,
  DEFAULT_LIMIT,
  LOOSE_LIMIT,
} from './querySchema';
import { type Matched } from './queryMatching';

function termTotals(sections: Section[]): TermTotals {
  const seats = seatTotals(sections);
  return {
    openSeats: seats.available,
    sections: sections.length - seats.uncapped,
    uncapped: seats.uncapped,
  };
}

export function totalsOf(
  courses: Course[],
  seatsYear: number | null,
): SearchTotals {
  const byCrn = new Map<number, Section>();
  for (const course of courses) {
    if (seatsYear !== null && course.academicYear !== seatsYear) continue;
    for (const s of primarySections(course)) byCrn.set(s.crn, s);
  }
  const sections = [...byCrn.values()];
  return {
    ...termTotals(sections),
    seatsYear,
    courses: courses.length,
    byTerm: byTerm(sections, termTotals),
  };
}

type Dates = ReturnType<typeof termDates>;

function rowSections(
  course: Course,
  catalog: Catalog,
  dates: Dates,
): SectionBrief[] {
  const lectures = course.lectures?.length
    ? course.lectures.map(g => ({ s: g.section, kind: 'lecture' as const }))
    : (course.standaloneLabs ?? []).map((s: Section) => ({
        s,
        kind: 'standaloneLab' as const,
      }));
  return lectures.map(({ s, kind }) =>
    toSectionBrief(s, kind, catalog.rmp, dates?.[s.computedTerm as TermLetter]),
  );
}

/**
 * The labs and discussions that passed every filter, each once, with the
 * matching lectures it goes with: the row's course is the filtered one, so
 * its lecture groups hold only those.
 */
function rowCompanions(
  course: Course,
  catalog: Catalog,
  dates: Dates,
): CompanionBrief[] {
  const byCrn = new Map<number, CompanionBrief>();
  for (const group of course.lectures ?? []) {
    const companions = [
      ...group.compatibleDiscussions.map(s => ({
        s,
        kind: 'discussion' as const,
      })),
      ...group.compatibleLabs.map(s => ({ s, kind: 'lab' as const })),
    ];
    for (const { s, kind } of companions) {
      let brief = byCrn.get(s.crn);
      if (!brief) {
        brief = {
          ...toSectionBrief(
            s,
            kind,
            catalog.rmp,
            dates?.[s.computedTerm as TermLetter],
          ),
          pairsWith: [],
        };
        byCrn.set(s.crn, brief);
      }
      brief.pairsWith.push(group.section.crn);
    }
  }
  return [...byCrn.values()];
}

/** The page of rows asked for, and its limit. */
export function pageRows(
  catalog: Catalog,
  query: CourseQuery,
  m: Matched,
): { limit: number; courses: CourseRow[] } {
  const includeSections =
    query.includeSections ??
    (!picksCoursesOnly(query.filters) ||
      !!query.filters.searchText?.professorOnly);
  const limit =
    query.limit ?? (m.search?.descriptionOnly ? LOOSE_LIMIT : DEFAULT_LIMIT);
  const calendars = new Map<number, Dates>();
  const courses = m.matches.slice(query.offset, query.offset + limit).map(c => {
    // Under the difficulty sort, the row's top instructor is the easiest
    // rated, the one the order went by.
    const row: CourseRow = toCourseSummary(
      c,
      catalog.rmp,
      query.sort === 'difficulty' ? 'difficulty' : 'rating',
    );
    const early =
      c.academicYear !== undefined && isUnpublished(catalog, c.academicYear);
    if (early) row.earlyEntry = true;
    if (includeSections && !early) {
      const year = c.academicYear ?? currentAcademicYear(catalog);
      if (!calendars.has(year)) calendars.set(year, termDates(catalog, year));
      const dates = calendars.get(year) ?? null;
      row.sections = rowSections(c, catalog, dates);
      const companions = rowCompanions(c, catalog, dates);
      if (companions.length) row.companions = companions;
    }
    const match = m.matchOf.get(c);
    if (match) row.match = match;
    return row;
  });
  return { limit, courses };
}
