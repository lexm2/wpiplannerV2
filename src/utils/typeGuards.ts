import { AcademicTerm, SelectedCourse } from '../types/schedule';
import { sectionsOf } from './courseUtils';

/** Type guards and validation utilities for runtime data integrity checks. */

/**
 * Safe getter for computed term. Canonical kind order puts the lecture first -
 * the primary component when there is one - then discussion, then lab.
 */
export function getComputedTerm(sc: SelectedCourse): string | null {
  return (
    sectionsOf(sc.selected).find(s => s.computedTerm)?.computedTerm ?? null
  );
}

/** The four quarter terms, in academic-year order. */
export const QUARTERS = [
  AcademicTerm.A,
  AcademicTerm.B,
  AcademicTerm.C,
  AcademicTerm.D,
] as const;
export type Quarter = 'A' | 'B' | 'C' | 'D';
/** Every term a section can have, quarters first. */
export const TERMS = [...QUARTERS, AcademicTerm.F, AcademicTerm.S] as const;

/** QUARTERS as strings, to look up any term in. */
export const QUARTER_TERMS: readonly string[] = [...QUARTERS];
/** Semester terms: F runs through A and B, S through C and D. */
export const SEMESTER_TERMS: readonly string[] = ['F', 'S'];
/** TERMS as strings, to look up any term in. */
export const TERM_ORDER: readonly string[] = [...TERMS];

/** A term's place in TERM_ORDER; terms outside it go last. */
export function termRank(term: string): number {
  const i = TERM_ORDER.indexOf(term);
  return i === -1 ? TERM_ORDER.length : i;
}

const TERM_NAMES: Record<string, { short: string; long: string }> = {
  A: { short: 'A Term', long: 'A Term (Fall 1)' },
  B: { short: 'B Term', long: 'B Term (Fall 2)' },
  C: { short: 'C Term', long: 'C Term (Spring 1)' },
  D: { short: 'D Term', long: 'D Term (Spring 2)' },
  F: { short: 'Fall semester', long: 'Fall semester (A and B terms)' },
  S: { short: 'Spring semester', long: 'Spring semester (C and D terms)' },
};

/** A term's display name; 'long' says where it falls in the year. */
export function termName(term: string, form: 'short' | 'long' = 'short') {
  return TERM_NAMES[term]?.[form] ?? `${term} Term`;
}

/** A tooltip for a semester term's badge, which a single letter undersells. */
export function semesterTermLabel(term: string): string | undefined {
  return SEMESTER_TERMS.includes(term) ? termName(term, 'long') : undefined;
}

/**
 * Maps a computed term to display terms
 * F (Fall graduate) -> ['A', 'B']
 * S (Spring graduate) -> ['C', 'D']
 * A/B/C/D -> [term]
 */
export function getDisplayTerms(computedTerm: string): string[] {
  if (computedTerm === 'F') {
    return ['A', 'B'];
  } else if (computedTerm === 'S') {
    return ['C', 'D'];
  }
  return [computedTerm];
}
