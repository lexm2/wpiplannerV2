/**
 * What gets written in a sheet's boxes, shared by the page and the downloaded
 * PDF so the two always read the same.
 */
import type { BoxPart, Rect, SheetBox } from '../../../types/trackingSheet';
import { fitTier } from './sheetAccepts';
import type { SheetEntry } from './sheetEntries';

/** What the student typed in a box's part is stored under this. */
export const writtenKey = (box: string, part: BoxPart): string =>
  `${box}:${part}`;

/** Typed into a printed course's tick box to check it off by hand. */
export const TICK = 'x';

const partsOf = (box: SheetBox): BoxPart[] =>
  Object.keys(box.parts) as BoxPart[];

export const hasWriting = (
  box: SheetBox,
  written: Record<string, string>,
): boolean => partsOf(box).some(p => written[writtenKey(box.key, p)]);

/** What was typed elsewhere, with a box's own writing erased. */
export function withoutWriting(
  box: SheetBox,
  written: Record<string, string>,
): Record<string, string> {
  if (!hasWriting(box, written)) return written;
  const erased = new Set(partsOf(box).map(p => writtenKey(box.key, p)));
  return Object.fromEntries(
    Object.entries(written).filter(([key]) => !erased.has(key)),
  );
}

/** A course as a student would write it in the row: code, title, term, grade. */
export function courseWriting(entry: SheetEntry): Record<BoxPart, string> {
  return {
    course: entry.code.replace(/\s*\/\s*/g, '/'),
    title: entry.title,
    term: entry.source === 'transfer' ? 'TR' : (entry.termLabel ?? ''),
    grade: entry.source === 'in_progress' ? 'IP' : (entry.grade ?? ''),
  };
}

/**
 * What a ticked course's box needs written beside the tick: nothing for the
 * course printed there, else the code of the one standing in for it.
 */
export function tickWriting(box: SheetBox, entry: SheetEntry): string {
  return fitTier(entry.codes, box.accepts) === 'course'
    ? ''
    : courseWriting(entry).course;
}

const LARGEST = 8.5;
const SMALLEST = 4;

/** The type size, in points, that fits a line of text in a box. */
export function fitText(text: string, [, , width, height]: Rect): number {
  // Helvetica's capitals and digits average a little under 0.6 em.
  const byWidth = (width - 3) / (Math.max(text.length, 1) * 0.58);
  return Math.max(SMALLEST, Math.min(LARGEST, height * 0.82, byWidth));
}

const STATUS: Record<SheetEntry['source'], string> = {
  completed: 'completed',
  transfer: 'transfer credit',
  in_progress: 'in progress',
  schedule: 'scheduled',
};

/** "completed, grade A", "in progress", "scheduled". */
export function statusWords(
  entry: Pick<SheetEntry, 'source' | 'grade'>,
): string {
  const words = STATUS[entry.source];
  return entry.grade ? `${words}, grade ${entry.grade}` : words;
}
