/**
 * How a sheet's sections lay out on the page. Each section stays whole, in
 * the sheet's reading order, and the page splits them into as many columns as
 * its width holds. The PDF's own two columns are not copied: a section split
 * across them read as two sections, and two columns left half a wide screen
 * empty.
 *
 * The split is computed here, from each section's contents, rather than left
 * to CSS multi-column: multicol rebalances on every height change, so opening
 * a section's rules would move the sections around it, often the one just
 * clicked. Splitting by contents with rules folded keeps every section where
 * it is; opening rules only lengthens its own column.
 */
import type { SheetSection, TrackingSheet } from '../../../types/trackingSheet';

export interface SheetLayout {
  /**
   * Sections that must stay in one column together: one section, or a group
   * band ("DISCIPLINARY FOUNDATIONAL COURSES") with every section under it,
   * since a member at the top of the next column would have nothing to say
   * whose it is. On engineering sheets the group is the major itself, and at
   * most about as long as Computer Science's single major section.
   */
  blocks: SheetSection[][];
  /** Numbered notes come last. */
  notes: { n: number; text: string }[];
}

export function layoutSheet(sheet: TrackingSheet): SheetLayout {
  const blocks: SheetSection[][] = [];
  for (const section of sheet.sections) {
    const group = blocks.at(-1)?.[0];
    if (group?.kind === 'group' && section.group === group.id)
      blocks.at(-1)!.push(section);
    else blocks.push([section]);
  }
  const notes = sheet.notes.flatMap(note =>
    note.n === null ? [] : [{ n: note.n, text: note.text }],
  );
  return { blocks, notes };
}

/**
 * A line or two of rules ("ECON, ENV, GOV, PSY, SD, SOC, SS, STS...") is what
 * a student places a course by, so it shows. Paragraphs of policy (Humanities
 * and Arts runs to a thousand characters) bury the slots, so they fold behind
 * the section's Rules button.
 */
const SHORT_RULES = 120;

export function rulesFold(section: SheetSection): boolean {
  let chars = 0;
  for (const item of section.content)
    if (item.type === 'text') chars += item.text.length;
  return chars > SHORT_RULES;
}

/** Narrower and a slot's course has no room beside its term, grade and units. */
const MIN_COLUMN_REM = 28;
const COLUMN_GAP_REM = 1;

export function columnCount(widthRem: number): number {
  return Math.max(
    1,
    Math.floor((widthRem + COLUMN_GAP_REM) / (MIN_COLUMN_REM + COLUMN_GAP_REM)),
  );
}

/** Rough rendered height in px, rules folded. Only the ratios matter. */
function blockHeight(block: SheetSection[]): number {
  let px = 16;
  for (const section of block) {
    if (section.kind === 'group') {
      px += 40;
      continue;
    }
    px += 50;
    const showRules = !rulesFold(section);
    let slots = 0;
    for (const item of section.content) {
      if (item.type === 'slot') slots++;
      else if (item.type === 'heading') px += 26;
      else if (showRules) px += 4 + 17 * Math.ceil(item.text.length / 55);
    }
    if (slots) px += 20 + 37 * slots;
  }
  return px;
}

/**
 * Splits the blocks, in order, into at most `n` columns whose tallest is as
 * short as it can be. Ties leave the earlier columns fuller, as a page reads.
 */
export function balanceColumns(
  blocks: SheetSection[][],
  n: number,
): SheetSection[][][] {
  const k = blocks.length;
  const cols = Math.min(n, k);
  if (cols <= 1) return [blocks];
  const prefix = [0];
  for (const block of blocks) prefix.push(prefix.at(-1)! + blockHeight(block));
  // best[j][i]: the shortest tallest column when blocks [0, i) fill j columns.
  const best = [prefix.map(() => Infinity)];
  const cut: number[][] = [[]];
  best.push(prefix.slice());
  cut.push(prefix.map(() => 0));
  for (let j = 2; j <= cols; j++) {
    best.push(prefix.map(() => Infinity));
    cut.push(prefix.map(() => 0));
    for (let i = j; i <= k; i++) {
      for (let m = j - 1; m < i; m++) {
        const tallest = Math.max(best[j - 1][m], prefix[i] - prefix[m]);
        if (tallest <= best[j][i]) {
          best[j][i] = tallest;
          cut[j][i] = m;
        }
      }
    }
  }
  const columns: SheetSection[][][] = [];
  let end = k;
  for (let j = cols; j >= 1; j--) {
    const start = j === 1 ? 0 : cut[j][end];
    columns.unshift(blocks.slice(start, end));
    end = start;
  }
  return columns;
}

/** The sheet's unnumbered lines ("Minimum total academic credit = 15 units"). */
export function unnumberedNotes(sheet: TrackingSheet): string[] {
  return sheet.notes.filter(note => note.n === null).map(note => note.text);
}
