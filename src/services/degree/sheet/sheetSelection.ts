/**
 * Choosing which tracking sheet applies to a student: their class year from
 * the transcript, and the sheet(s) for their major and that year.
 */
import type { StudentRecord } from '../../../types/degree';
import type {
  TrackingSheetIndex,
  TrackingSheetIndexEntry,
} from '../../../types/trackingSheet';
import { academicYearForPeriod } from '../catalogLookup';

/** Years from entering to graduating. */
const YEARS_TO_DEGREE = 4;

/**
 * The year the student's class graduates, from their earliest WPI term. A
 * Spring C-term start belongs to the previous fall's academic year, which is
 * what a sheet's "entering AY" means. Transfer credit has no term and is
 * ignored. null when the record has no WPI term.
 */
export function classYearFromRecord(record: StudentRecord): number | null {
  let first: number | null = null;
  for (const course of record.courses) {
    if (course.isTransfer) continue;
    const year = academicYearForPeriod(course.period);
    if (year !== null && (first === null || year < first)) first = year;
  }
  return first === null ? null : first + YEARS_TO_DEGREE;
}

/** Case, punctuation, dash style and "&" vs "and" do not tell two names apart. */
function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[‐-―−]/g, '-')
    .replace(/[^a-z0-9-]+/g, ' ')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The program is the major, or the major followed by a separator ("Aerospace Engineering-Astronautical"). */
function programMatches(program: string, major: string): boolean {
  if (!major) return false;
  return program === major || program.startsWith(`${major}-`);
}

export type SheetMatch =
  | { kind: 'one'; entry: TrackingSheetIndexEntry }
  /** Concentrations or variants; the student picks. */
  | { kind: 'choices'; entries: TrackingSheetIndexEntry[] }
  | {
      kind: 'none';
      /**
       * `no_program`: no sheet is published for this major. `no_year`: it has
       * sheets, but not for this class year. `unparsed`: the year's sheet
       * exists but could not be read. `no_class_year`: the class year is unknown.
       */
      reason: 'no_program' | 'no_year' | 'unparsed' | 'no_class_year';
      /** Class years that do have a readable sheet for the major. */
      availableYears: number[];
    };

export function matchSheets(
  index: TrackingSheetIndex,
  major: string,
  classYear: number | null,
): SheetMatch {
  const wanted = normalizeName(major);
  const ofProgram = index.sheets.filter(s =>
    programMatches(normalizeName(s.program), wanted),
  );
  const availableYears = [
    ...new Set(ofProgram.filter(s => s.status === 'ok').map(s => s.classYear)),
  ].sort((a, b) => a - b);

  if (!ofProgram.length)
    return { kind: 'none', reason: 'no_program', availableYears };
  if (classYear === null)
    return { kind: 'none', reason: 'no_class_year', availableYears };

  const ofYear = ofProgram.filter(s => s.classYear === classYear);
  const ok = ofYear.filter(s => s.status === 'ok');
  if (ok.length === 1) return { kind: 'one', entry: ok[0] };
  if (ok.length > 1) return { kind: 'choices', entries: ok };
  return {
    kind: 'none',
    reason: ofYear.length ? 'unparsed' : 'no_year',
    availableYears,
  };
}

/**
 * The unreadable sheet WPI publishes for this major and class year, for a link
 * to its PDF when the automatic choice found nothing readable.
 */
export function unparsedEntryFor(
  index: TrackingSheetIndex,
  major: string,
  classYear: number | null,
): TrackingSheetIndexEntry | null {
  if (classYear === null) return null;
  const wanted = normalizeName(major);
  return (
    index.sheets.find(
      s =>
        s.status === 'unparsed' &&
        s.classYear === classYear &&
        programMatches(normalizeName(s.program), wanted),
    ) ?? null
  );
}

/** The index's program names that a Workday major refers to, for preselecting one in a picker. */
export function programsForMajor(
  index: TrackingSheetIndex,
  major: string,
): string[] {
  const wanted = normalizeName(major);
  return [
    ...new Set(
      index.sheets
        .filter(s => programMatches(normalizeName(s.program), wanted))
        .map(s => s.program),
    ),
  ];
}
