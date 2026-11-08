/**
 * Words for what the sheet page shows: the grade column, and the sentences a
 * screen reader hears for a row. Kept apart from the components so the wording
 * is tested in one place.
 */
import type { SheetSlot } from '../../../types/trackingSheet';
import type { SheetEntry } from './sheetEntries';

/** What the Grade column says. Transfer credit adds its own marker beside it. */
export function gradeLabel(
  entry: Pick<SheetEntry, 'source' | 'grade'>,
): string {
  switch (entry.source) {
    case 'in_progress':
      return 'IP';
    case 'schedule':
      return 'Sched.';
    default:
      return entry.grade ?? '';
  }
}

const SOURCE_WORDS: Record<SheetEntry['source'], string> = {
  completed: 'completed',
  transfer: 'transfer credit',
  in_progress: 'in progress',
  schedule: 'scheduled',
};

/** "completed, grade A", "in progress", "scheduled". */
export function statusWords(
  entry: Pick<SheetEntry, 'source' | 'grade'>,
): string {
  const words = SOURCE_WORDS[entry.source];
  const graded =
    (entry.source === 'completed' || entry.source === 'transfer') &&
    entry.grade;
  return graded ? `${words}, grade ${entry.grade}` : words;
}

/** "Slot 26 (CS 4000 or higher)", or just "Slot 26"; "Extra slot" when the sheet prints no number. */
export function slotName(slot: Pick<SheetSlot, 'n' | 'hint'>): string {
  const base = slot.n ? `Slot ${slot.n}` : 'Extra slot';
  return slot.hint ? `${base} (${slot.hint})` : base;
}

/** What a filled row is called: the slot, then the course and how it stands. */
export function filledSlotName(
  slot: Pick<SheetSlot, 'n' | 'hint'>,
  entry: Pick<SheetEntry, 'code' | 'title' | 'source' | 'grade'>,
): string {
  return `${slotName(slot)}: ${entry.code}, ${entry.title}, ${statusWords(entry)}`;
}

/** The warning on a course sitting in a slot whose rule it does not fit. */
export function mismatchText(slot: Pick<SheetSlot, 'n' | 'hint'>): string {
  const which = slot.n ? `Slot ${slot.n}` : 'This slot';
  return slot.hint
    ? `${which} asks for ${slot.hint}`
    : `${which} has a rule this course does not fit`;
}

/** The title shown for a sheet; some print none (Policy Studies 2028). */
export function sheetTitle(sheet: {
  title: string;
  program: string;
  concentration: string | null;
}): string {
  if (sheet.title.trim()) return sheet.title;
  return sheet.concentration
    ? `${sheet.program} w/ ${sheet.concentration}`
    : sheet.program;
}

/** The option text for one of several sheets of the same program and year. */
export function concentrationLabel(concentration: string | null): string {
  return concentration ?? 'No concentration';
}
