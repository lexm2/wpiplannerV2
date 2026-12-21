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
  /** Courses of which only one counts, e.g. CS 2102 and CS 2103. */
  onlyOneOf?: string[][];
}

/**
 * How directly the sheet states what a row takes, which is how far `accepts`
 * can be trusted without a second source such as Workday:
 *
 * - `row`: the row prints it ("MA 2621 or 2631", "CS 2000 or higher").
 * - `area`: the row prints an area ("SYSTEMS") whose courses a note lists.
 * - `list`: the row is blank and its section says only which departments count.
 * - `section`: the row is blank and the section says more than was read
 *   ("must include 1/3 unit of biology"), so fitting it is not enough.
 *
 * Left out when the rule is unknown, or the row prints something that could
 * not be read ("Statics (e.g., ES 2501)").
 */
export type RuleSource = 'row' | 'area' | 'list' | 'section';

/** The requirement a box belongs to, as far as Workday's categories can name it. */
export type BoxKind =
  'hua' | 'wpe' | 'social_science' | 'iqp' | 'mqp' | 'free_electives' | 'major';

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
  /**
   * The part of the sheet it is in, the same for every box of that part. Only
   * for comparing: the Humanities major's section has WPI's own title.
   */
  section: string;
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
  rule?: RuleSource;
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
