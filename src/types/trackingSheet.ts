/**
 * A WPI program tracking sheet (page 1 of the PDF) as structured data.
 * Produced by scripts/tracking-sheets and served from public/tracking-sheets.
 */

/** Which courses may fill a slot or section; every field is optional because a sheet only sometimes says. */
export interface SlotAccepts {
  /** Exact course codes, e.g. "MA 2621". */
  courses?: string[];
  /** Any course in these departments. */
  departments?: string[];
  /** With `departments`: the course number must be at least this. */
  minLevel?: number;
  /** Course codes that are named in the text as not counting. */
  exclude?: string[];
}

export interface SheetText {
  /** A "heading" is a short title line such as "Depth Component". */
  type: 'text' | 'heading';
  text: string;
}

export interface SheetSlot {
  type: 'slot';
  /** The number printed on the sheet ("22", "7.1"); null for unnumbered extra lines. */
  n: string | null;
  hint: string | null;
  /** Term printed in the Term column of project slots ("A '29", "AY '29"). */
  termHint: string | null;
  /** 1/3 unit is 3 credits and 1/12 unit is 0.75, matching Workday. */
  credits: number;
  /** The units exactly as printed ("1/3"). */
  unitsLabel: string;
  accepts?: SlotAccepts;
}

export type SectionKind =
  | 'hua'
  | 'wpe'
  | 'social_science'
  | 'iqp'
  | 'mqp'
  | 'free_electives'
  | 'major'
  | 'group';

export interface SheetSection {
  /** Unique within the sheet. */
  id: string;
  title: string;
  /** The parenthetical after the title, as printed: "6/3 units". */
  units: string | null;
  kind: SectionKind;
  /**
   * Where the section sits on the PDF: the column it starts in, and the index
   * into `content` where it carries on at the top of column 1. A record of the
   * source only: the page lays sections out by its own width (sheetLayout.ts).
   */
  column: 0 | 1;
  splitAt?: number;
  /** Id of the `group` section this one sits under. */
  group?: string;
  /** Numbered notes the header refers to: "(Notes 1, 2)". */
  noteRefs?: number[];
  content: Array<SheetText | SheetSlot>;
  accepts?: SlotAccepts;
}

export interface SheetNote {
  /** The note's number, or null for the unnumbered lines at the top of the sheet. */
  n: number | null;
  text: string;
}

export interface TrackingSheet {
  id: string;
  program: string;
  concentration: string | null;
  classYear: number;
  /** The sheet's title line, e.g. "COMPUTER SCIENCE MAJOR". */
  title: string;
  /** e.g. "Effective for students entering AY 2026-2027". */
  effective: string | null;
  source: { url: string; page: number };
  notes: SheetNote[];
  /** Places where the sheet disagrees with itself, e.g. a header promising 2/3 unit above three slots. */
  warnings?: string[];
  /** In reading order: left column top to bottom, then right column. */
  sections: SheetSection[];
}

export interface TrackingSheetIndexEntry {
  id: string;
  program: string;
  concentration: string | null;
  classYear: number;
  url: string;
  page: number;
  status: 'ok' | 'unparsed';
  reason?: string;
  warnings?: string[];
}

export interface TrackingSheetIndex {
  parserVersion: number;
  sheets: TrackingSheetIndexEntry[];
}
