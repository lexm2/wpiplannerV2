/**
 * A WPI program tracking sheet: one page of WPI's PDF, published beside the
 * app as `<id>.pdf`, and where its boxes are, as `<id>.json`. Produced by
 * scripts/tracking-sheets and served from public/tracking-sheets.
 */

/** Which courses a box takes; every field is optional because a sheet only sometimes says. */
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

/** The requirement a box belongs to, as far as Workday's categories can name it. */
export type BoxKind =
  | 'hua'
  | 'wpe'
  | 'social_science'
  | 'iqp'
  | 'mqp'
  | 'free_electives'
  | 'major';

/** Left, top, width, height in PDF points, from the page's top left corner. */
export type Rect = [number, number, number, number];

/** The parts of a row a course writes itself into. */
export type BoxPart = 'course' | 'title' | 'term' | 'grade';

/** A place on the sheet for one course: a whole row, or a single box. */
export interface SheetBox {
  /**
   * What placements are saved under. Made of the section, the printed hint and
   * a count, not the row number, so a renumbered sheet keeps its courses.
   */
  key: string;
  /** What the row is called, for a reader who can't see the page. */
  label: string;
  /** Where each part is written. `course` is always there, see `blank`. */
  parts: { course: Rect } & Partial<Record<BoxPart, Rect>>;
  /**
   * WPI printed no course box: `paper` is the empty paper beside what the row
   * prints ("IQP"), and `tick` a printed course with nothing to fill in, which
   * gets a check mark.
   */
  blank?: 'paper' | 'tick';
  kind: BoxKind;
  accepts?: SlotAccepts;
}

/** A box that is not for a course: the name, the advisor, a y/n answer. */
export interface SheetField {
  key: string;
  label: string;
  rect: Rect;
  type?: 'lines' | 'check';
}

export interface TrackingSheet {
  id: string;
  /**
   * Changes whenever the PDF does. The page asks for `<id>.pdf?<pdf>`, so a
   * browser never lays these boxes over an older copy it had cached.
   */
  pdf: string;
  /** Page size in points. */
  width: number;
  height: number;
  /** In reading order: left column top to bottom, then right column. */
  boxes: SheetBox[];
  fields: SheetField[];
  links: { url: string; rect: Rect }[];
}

export interface TrackingSheetIndexEntry {
  id: string;
  program: string;
  concentration: string | null;
  classYear: number;
  /** WPI's own copy, and the page of it the sheet is. */
  url: string;
  page: number;
  /** Why the app has no copy of this sheet, when it has none. */
  problem?: string;
}

export interface TrackingSheetIndex {
  version: number;
  sheets: TrackingSheetIndexEntry[];
}
