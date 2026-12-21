/**
 * Which tracking sheet the Degree page shows: the one the student chose, else
 * the one for their major and class year, else a default, so there is always a
 * sheet to look at.
 */
import type { StudentRecord } from '../../../types/degree';
import type {
  TrackingSheetIndex,
  TrackingSheetIndexEntry,
} from '../../../types/trackingSheet';
import { academicYearForPeriod } from '../catalogLookup';

export const TRACKING_SHEETS_URL =
  'https://www.wpi.edu/student-experience/resources/academic-advising/program-tracking-sheets';

/** The sheet shown with nothing to go by: WPI's largest major. */
const DEFAULT_PROGRAM = 'Computer Science';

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

export type SheetChoice =
  /** The choice needs the index, which has not arrived. */
  | { kind: 'waiting' }
  | { kind: 'sheet'; id: string }
  /** The record doesn't settle it, so the student picks. */
  | {
      kind: 'pick';
      /** `several`: the major has concentrations. The rest: no sheet to show. */
      why: 'several' | 'no_program' | 'no_year' | 'no_class_year' | 'no_copy';
      /** The sheets to pick from: those of the class year, else every year's. */
      options: TrackingSheetIndexEntry[];
      /** WPI's own file, for a sheet the app has no copy of. */
      url: string | null;
    };

/**
 * `worked` is the sheets the student has put something on, oldest first.
 * Without a record the latest of them stays up, so that work on the default
 * sheet doesn't vanish when a newer class year becomes the default.
 */
export function chooseSheet(
  sheetId: string | null,
  record: StudentRecord | null,
  index: TrackingSheetIndex | null,
  worked: readonly string[] = [],
): SheetChoice {
  // A sheet that left the index (a weekly refresh drops one) falls back to
  // the automatic choice rather than a download that can only fail.
  if (
    sheetId &&
    (!index || index.sheets.some(s => s.id === sheetId && !s.problem))
  )
    return { kind: 'sheet', id: sheetId };

  if (!index) return { kind: 'waiting' };
  if (!record) {
    const shown = index.sheets.filter(s => !s.problem);
    const last = [...worked].reverse().find(id => shown.some(s => s.id === id));
    const fallback =
      last ??
      closestSheet(shown, { program: DEFAULT_PROGRAM, classYear: null })?.id ??
      shown[0]?.id;
    return fallback
      ? { kind: 'sheet', id: fallback }
      : { kind: 'pick', why: 'no_program', options: [], url: null };
  }

  const wanted = normalizeName(record.major);
  const ofProgram = index.sheets.filter(s =>
    programMatches(normalizeName(s.program), wanted),
  );
  const classYear = classYearFromRecord(record);
  const ofYear = ofProgram.filter(s => s.classYear === classYear);
  const usable = ofYear.filter(s => !s.problem);
  if (usable.length === 1) return { kind: 'sheet', id: usable[0].id };
  return {
    kind: 'pick',
    why: !ofProgram.length
      ? 'no_program'
      : classYear === null
        ? 'no_class_year'
        : usable.length
          ? 'several'
          : ofYear.length
            ? 'no_copy'
            : 'no_year',
    options: usable.length ? usable : ofProgram.filter(s => !s.problem),
    url: ofYear.find(s => s.problem)?.url ?? null,
  };
}

/**
 * The student's own choice of sheet once a Workday file is imported: null to go
 * by the file instead. A first file, or one whose major or class year differs
 * from the last, replaces a choice it doesn't agree with. The same file again
 * leaves it alone, since a sheet chosen after an import was chosen on purpose.
 */
export function sheetIdAfterImport(
  sheetId: string | null,
  previous: StudentRecord | null,
  record: StudentRecord,
  index: TrackingSheetIndex | null,
): string | null {
  if (
    previous &&
    normalizeName(previous.major) === normalizeName(record.major) &&
    classYearFromRecord(previous) === classYearFromRecord(record)
  )
    return sheetId;
  const byFile = chooseSheet(null, record, index);
  if (byFile.kind === 'sheet') return null;
  // Asking again is only worth it with something better to offer.
  return byFile.kind === 'pick' &&
    byFile.options.length > 0 &&
    !byFile.options.some(s => s.id === sheetId)
    ? null
    : sheetId;
}

/**
 * The sheet to switch to when one of the picker's choices changes: the closest
 * one that matches it, keeping the other choices where they still apply. Class
 * years go to the nearest, the newer on a tie.
 */
export function closestSheet(
  sheets: readonly TrackingSheetIndexEntry[],
  want: {
    program: string;
    concentration?: string | null;
    classYear: number | null;
  },
): TrackingSheetIndexEntry | null {
  const year = want.classYear ?? Infinity;
  const off = (s: TrackingSheetIndexEntry): number =>
    want.classYear === null ? -s.classYear : Math.abs(s.classYear - year);
  return (
    sheets
      .filter(s => s.program === want.program)
      .sort(
        (a, b) =>
          Number(a.concentration !== want.concentration) -
            Number(b.concentration !== want.concentration) ||
          off(a) - off(b) ||
          b.classYear - a.classYear,
      )[0] ?? null
  );
}
