/**
 * Data model for a parsed WPI Workday "View My Academic Progress" export.
 *
 * A degree course is a transcript line (grade / term / transfer flags) and is
 * intentionally distinct from the catalog `Course` in types/types.ts - they are
 * different concepts.
 *
 * The model is deliberately plain (no Map/Set) so it round-trips cleanly through
 * JSON for localStorage persistence.
 */

import * as z from 'zod';

/** Raise it when the stored shape changes, and upgrade older ones in readStudentRecord. */
export const DEGREE_SCHEMA_VERSION = 2 as const;

const PeriodSchema = z.object({
  // An unrecognized Workday period has only raw text. JSON encodes its NaN as null.
  year: z
    .union([z.number().int(), z.nan(), z.null()])
    .transform(year => year ?? NaN),
  season: z.enum(['Fall', 'Spring']),
  term: z
    .string()
    .regex(/^[A-E]$/)
    .nullable(),
  raw: z.string(),
});

const CourseSchema = z.object({
  code: z.string(),
  department: z.string(),
  number: z.string(),
  title: z.string(),
  credits: z.number(),
  grade: z.string().nullable(),
  isTransfer: z.boolean(),
  isInProgress: z.boolean(),
  period: PeriodSchema.nullable(),
  satisfies: z.array(z.string()),
});

const RequirementSchema = z.object({
  rawName: z.string(),
  category: z.enum([
    'total_credits',
    'residency',
    'mqp',
    'mqp_completion',
    'iqp',
    'iqp_completion',
    'hua',
    'hua_completion',
    'social_science',
    'physical_education',
    'major_specific',
    'free_electives',
    'unused',
  ]),
  scope: z.string(),
  name: z.string(),
  status: z.enum(['satisfied', 'in_progress', 'not_satisfied']),
  creditsRequired: z.number().nullable(),
  creditsRemaining: z.number().nullable(),
  coursesRemaining: z.number().nullable(),
});

export const StudentRecordSchema = z.object({
  schemaVersion: z.literal(DEGREE_SCHEMA_VERSION),
  major: z.string(),
  degree: z.string(),
  startYear: z.number().int().nullable(),
  importedAt: z.string(),
  requirements: z.array(RequirementSchema),
  courses: z.array(CourseSchema),
});

export type StudentRecord = z.output<typeof StudentRecordSchema>;
export type Requirement = z.output<typeof RequirementSchema>;
export type RequirementStatus = Requirement['status'];
export type RequirementCategory = Requirement['category'];
export type AppliedCourse = z.output<typeof CourseSchema>;
export type AcademicPeriod = z.output<typeof PeriodSchema>;

/**
 * What the student has decided on the Degree page, apart from the Workday
 * record so a re-import replaces the transcript without discarding it. Plain
 * objects only: this is persisted.
 */
export interface DegreeSheetConfig {
  schemaVersion: 3;
  /** The sheet the student chose, or null to go by their Workday record. */
  sheetId: string | null;
  /**
   * Sheet id -> course (a sheet entry's key) -> box key, or `'list'` for a
   * course the student took off the sheet.
   */
  placed: Record<string, Record<string, string>>;
  /** Sheet id -> what the student typed, by writtenKey() or a field's key. */
  written: Record<string, Record<string, string>>;
}

export const DEGREE_SHEET_CONFIG_VERSION = 3 as const;

export const EMPTY_SHEET_CONFIG: DegreeSheetConfig = {
  schemaVersion: DEGREE_SHEET_CONFIG_VERSION,
  sheetId: null,
  placed: {},
  written: {},
};
