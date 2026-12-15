/**
 * Every course the tracking-sheet page can show: the transcript's courses and
 * the active schedule's. An entry is just a course plus the evidence needed to
 * place it; where it sits is decided elsewhere (fillSheet).
 */
import type {
  AppliedCourse,
  RequirementCategory,
  StudentRecord,
} from '../../../types/degree';
import { AcademicTerm, type SelectedCourse } from '../../../types/schedule';
import { COMPONENT_KINDS, type Course } from '../../../types/types';
import { academicYearForPeriod, candidateCodes } from '../catalogLookup';

type SheetEntrySource = 'completed' | 'transfer' | 'in_progress' | 'schedule';

export interface SheetEntry {
  /** `wd:<code>|<period>` for the transcript, `sc:<catalog course id>` for the schedule. */
  key: string;
  source: SheetEntrySource;
  /** As Workday or the catalog prints it; a cross-listed course stays one entry ("CS 2022/ MA 2201"). */
  code: string;
  /** Every "DEPT NUM" the course goes by. */
  codes: string[];
  title: string;
  credits: number;
  grade: string | null;
  /** Short term for display ("A '25", "Fall '25"); null for transfer credit or when unknown. */
  termLabel: string | null;
  /** Catalog academic year (the fall year) to resolve the course in the catalog. */
  year: number | null;
  /**
   * Workday's categories for the requirements the course counts for,
   * de-duplicated; empty for schedule entries.
   */
  categories: RequirementCategory[];
}

const courseCode = (course: Course): string =>
  `${course.departmentAbbr} ${course.number}`;

/** True if an applied-course code (possibly cross-listed "CS 2022/ MA 2201") equals `code`. */
function appliedCodeMatches(appliedCode: string, code: string): boolean {
  return appliedCode.split('/').some(part => part.trim() === code);
}

const canonicalCodes = (code: string): string[] =>
  candidateCodes(code).map(c => `${c.dept} ${c.number}`);

const twoDigitYear = (year: number): string =>
  String(year % 100).padStart(2, '0');

function transcriptTermLabel(period: AppliedCourse['period']): string | null {
  if (!period || !Number.isFinite(period.year)) return null;
  const yy = `'${twoDigitYear(period.year)}`;
  return period.term ? `${period.term} ${yy}` : `${period.season} ${yy}`;
}

function transcriptEntry(
  course: AppliedCourse,
  categoryOf: ReadonlyMap<string, RequirementCategory>,
): SheetEntry {
  const categories = [
    ...new Set(
      course.satisfies.flatMap(name => {
        const c = categoryOf.get(name);
        return c ? [c] : [];
      }),
    ),
  ];
  return {
    key: `wd:${course.code}|${course.period?.raw ?? 'transfer'}`,
    source: course.isTransfer
      ? 'transfer'
      : course.isInProgress
        ? 'in_progress'
        : 'completed',
    code: course.code,
    codes: canonicalCodes(course.code),
    title: course.title,
    credits: course.credits,
    grade: course.grade,
    termLabel: course.isTransfer ? null : transcriptTermLabel(course.period),
    year: academicYearForPeriod(course.period),
    categories,
  };
}

/**
 * The schedule's term as "C '27". Fall terms sit in the academic year's first
 * calendar year; C, D and the later terms fall in the next one.
 */
function scheduleTermLabel(
  sc: SelectedCourse,
  academicYear: number | null,
): string | null {
  const terms: AcademicTerm[] = [];
  for (const kind of COMPONENT_KINDS) {
    const term = sc.selected[kind]?.computedTerm;
    if (term && term !== AcademicTerm.ALL && !terms.includes(term))
      terms.push(term);
  }
  if (!terms.length) return null;
  return terms
    .map(term => {
      const label =
        term === AcademicTerm.F
          ? 'Fall'
          : term === AcademicTerm.S
            ? 'Spring'
            : term;
      if (academicYear == null) return label;
      const fall =
        term === AcademicTerm.A ||
        term === AcademicTerm.B ||
        term === AcademicTerm.F;
      return `${label} '${twoDigitYear(fall ? academicYear : academicYear + 1)}`;
    })
    .join(' / ');
}

function scheduleEntry(
  sc: SelectedCourse,
  scheduleYear: number | null,
): SheetEntry {
  const course = sc.course;
  const year = scheduleYear ?? course.academicYear ?? null;
  return {
    key: `sc:${course.id}`,
    source: 'schedule',
    code: courseCode(course),
    codes: scheduleCodes(course),
    title: course.name,
    credits: course.minCredits,
    grade: null,
    termLabel: scheduleTermLabel(sc, year),
    year: course.academicYear ?? scheduleYear,
    categories: [],
  };
}

/** A course's own code plus its cross-listings. */
function scheduleCodes(course: Course): string[] {
  const codes = [
    courseCode(course),
    ...course.crossListedWith.flatMap(canonicalCodes),
  ];
  return [...new Set(codes)];
}

/**
 * The schedule courses a degree-wide aggregate counts: those not already on the
 * transcript. A cross-listed twin of one already counted or on the transcript
 * is skipped too, since the same class under another code is one class. A
 * course's codes are its own plus its cross-listings; if any is already seen
 * the course is skipped, otherwise all of them are marked seen.
 */
function countedScheduleCourses(
  record: StudentRecord | null,
  selectedCourses: SelectedCourse[],
): SelectedCourse[] {
  const transcriptCodes = record?.courses.map(c => c.code) ?? [];
  const seen = new Set<string>();
  const counted: SelectedCourse[] = [];
  for (const sc of selectedCourses) {
    const codes = scheduleCodes(sc.course);
    if (codes.some(code => seen.has(code))) continue;
    if (
      codes.some(code =>
        transcriptCodes.some(tc => appliedCodeMatches(tc, code)),
      )
    )
      continue;
    for (const code of codes) seen.add(code);
    counted.push(sc);
  }
  return counted;
}

/**
 * Transcript entries in record order, then schedule entries in schedule order.
 * `scheduleYear` is the active schedule's academic year (2026 for 2026-27).
 */
export function buildSheetEntries(
  record: StudentRecord | null,
  selectedCourses: SelectedCourse[],
  scheduleYear: number | null,
): SheetEntry[] {
  const categoryOf = new Map(
    (record?.requirements ?? []).map(r => [r.rawName, r.category]),
  );
  const entries = [
    ...(record?.courses ?? []).map(c => transcriptEntry(c, categoryOf)),
    ...countedScheduleCourses(record, selectedCourses).map(sc =>
      scheduleEntry(sc, scheduleYear),
    ),
  ];
  // A repeated key would make one entry shadow the other in pins and the fill.
  const seen = new Map<string, number>();
  return entries.map(entry => {
    const n = seen.get(entry.key) ?? 0;
    seen.set(entry.key, n + 1);
    return n === 0 ? entry : { ...entry, key: `${entry.key}#${n}` };
  });
}
