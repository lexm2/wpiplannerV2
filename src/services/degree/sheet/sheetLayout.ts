/**
 * How a sheet's sections lay out on the page. The paper sheet has two columns
 * and a section may start in the left one and carry on at the top of the
 * right ("continued"). Rendering keeps those two columns in the DOM; a narrow
 * page stacks them, which reads the same order again, so one layout serves
 * both widths.
 */
import type { SheetSection, TrackingSheet } from '../../../types/trackingSheet';

export interface SectionBlock {
  section: SheetSection;
  /** The slice of `section.content` this block shows. */
  from: number;
  to: number;
  /** The second half of a split section, at the top of the right column. */
  continued: boolean;
  /** The first half of a split section. */
  split: boolean;
}

export interface SheetLayout {
  columns: [SectionBlock[], SectionBlock[]];
  /** Numbered notes come last, in the right column. */
  notes: SheetNotesBlock | null;
}

interface SheetNotesBlock {
  notes: { n: number; text: string }[];
}

export function layoutSheet(sheet: TrackingSheet): SheetLayout {
  const left: SectionBlock[] = [];
  const continued: SectionBlock[] = [];
  const right: SectionBlock[] = [];
  for (const section of sheet.sections) {
    const length = section.content.length;
    const splitAt = section.splitAt;
    if (splitAt !== undefined && splitAt > 0 && splitAt < length) {
      const first: SectionBlock = {
        section,
        from: 0,
        to: splitAt,
        continued: false,
        split: true,
      };
      (section.column === 0 ? left : right).push(first);
      continued.push({
        section,
        from: splitAt,
        to: length,
        continued: true,
        split: true,
      });
    } else {
      (section.column === 0 ? left : right).push({
        section,
        from: 0,
        to: length,
        continued: false,
        split: false,
      });
    }
  }
  const numbered = sheet.notes.flatMap(note =>
    note.n === null ? [] : [{ n: note.n, text: note.text }],
  );
  return {
    columns: [left, [...continued, ...right]],
    notes: numbered.length ? { notes: numbered } : null,
  };
}

/** The sheet's unnumbered lines ("Minimum total academic credit = 15 units"). */
export function unnumberedNotes(sheet: TrackingSheet): string[] {
  return sheet.notes.filter(note => note.n === null).map(note => note.text);
}
