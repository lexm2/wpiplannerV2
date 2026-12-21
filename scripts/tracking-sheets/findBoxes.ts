/**
 * Works out from geometry what each fillable box of a tracking sheet is for.
 * WPI's field names say nothing ("7_2", "C ass Year", a course box named after
 * its section), and a box's width doesn't either: a long hint can leave the
 * course box narrower than the Term box beside it.
 */
import type { BoxPart } from '../../src/types/trackingSheet';
import { findGutter, groupLines, midY } from './lines';
import { normalizeText } from './text';
import type { PageContent, Widget, Word } from './types';

interface Area {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface FoundRow {
  /** Which of the page's two columns it is in; always 0 on a grid. */
  column: 0 | 1;
  y0: number;
  y1: number;
  parts: { course: Area } & Partial<Record<BoxPart, Area>>;
  blank?: 'paper' | 'tick';
  /** The row number as printed ("16", "7.2"), if it has one. */
  n: string | null;
  /** What the row prints where the course goes, or on a grid what names the box. */
  text: string;
}

export interface FoundField {
  label: string;
  area: Area;
  type?: 'lines' | 'check';
}

export interface FoundBoxes {
  layout: 'table' | 'checklist' | 'grid';
  gutter: number;
  rows: FoundRow[];
  fields: FoundField[];
  /** Words that belong to a row, so the rest can be read as section text. */
  rowWords: ReadonlySet<Word>;
}

/** Boxes of one row touch, give or take WPI's drawing. */
const TOUCHING = 8;
/** Boxes at least this tall are for writing lines of notes. */
const NOTES_HEIGHT = 40;
/** The name, year and advisor boxes sit above this. */
const HEADER_BOTTOM = 150;
/** The least paper a course code can be written on. */
const MIN_PAPER = 24;

const PRINTED_TERM = /^(?:[A-E]|AY|['‘’]\d\d|\/)$/;
const ROW_NUMBER = /^\(?(\d{1,2}(?:\.\d)?)\.?\)?\d*$/;
const ANSWER = /\?$/;
/** A printed course that stands alone in its cell: "MA 2610 or 2611 (or equiv.)". */
const PRINTED_COURSE =
  /^[A-Z]{2,4} ?\d{4}(?: or (?:[A-Z]{2,4} ?)?\d{4})?(?: \(or equiv\.?\))?$/;

const within = (w: Area, a: { y0: number; y1: number }): boolean =>
  midY(w) > a.y0 && midY(w) < a.y1;

const overlap = (a: Area, b: Area): number =>
  Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);

const hull = (areas: readonly Area[]): Area => ({
  x0: Math.min(...areas.map(a => a.x0)),
  x1: Math.max(...areas.map(a => a.x1)),
  y0: Math.min(...areas.map(a => a.y0)),
  y1: Math.max(...areas.map(a => a.y1)),
});

const textOf = (words: readonly Word[]): string =>
  normalizeText(
    groupLines(words)
      .map(l => l.text)
      .join(' '),
  );

const area = ({ x0, x1, y0, y1 }: Area): Area => ({ x0, x1, y0, y1 });

/**
 * Boxes beside each other on one line. A printed term ("AY '27") stands where
 * its box would, so it joins the boxes either side of it; any other text
 * between two boxes keeps them apart.
 */
function joinRows(widgets: readonly Widget[], words: readonly Word[]) {
  const rows: Widget[][] = [];
  for (const w of [...widgets].sort((a, b) => a.x0 - b.x0)) {
    const row = rows.find(r => {
      const last = r[r.length - 1];
      const shared = Math.min(last.y1, w.y1) - Math.max(last.y0, w.y0);
      if (shared < 0.5 * Math.min(last.y1 - last.y0, w.y1 - w.y0)) return false;
      if (w.x0 - last.x1 < TOUCHING) return true;
      const between = words.filter(
        t => within(t, last) && t.x0 >= last.x1 - 2 && t.x1 <= w.x0 + 2,
      );
      return between.length > 0 && between.every(t => PRINTED_TERM.test(t.t));
    });
    if (row) row.push(w);
    else rows.push([w]);
  }
  return rows;
}

/** The text just left of a box on its own line, back to the previous box or gap. */
function labelLeft(
  box: Area,
  words: readonly Word[],
  widgets: readonly Widget[],
  reach: number,
): string {
  const wall = Math.max(
    0,
    ...widgets
      .filter(w => w.x1 <= box.x0 + 1 && midY(w) > box.y0 && midY(w) < box.y1)
      .map(w => w.x1),
  );
  const line = words
    .filter(w => within(w, box) && w.x0 < box.x0 - 2 && w.x0 >= wall - 2)
    .sort((a, b) => b.x0 - a.x0);
  const kept: Word[] = [];
  let edge = box.x0;
  for (const w of line) {
    if (edge - w.x1 > (kept.length ? 12 : reach)) break;
    kept.push(w);
    edge = w.x0;
  }
  return tidy(textOf(kept));
}

/** Runs of words with no wide gap: the text of one table cell's line. */
function cellLines(words: readonly Word[]): { text: string; area: Area }[] {
  return groupLines(words).flatMap(line => {
    const runs: Word[][] = [];
    for (const w of line.words) {
      const run = runs.at(-1);
      if (run && w.x0 - run[run.length - 1].x1 < 6) run.push(w);
      else runs.push([w]);
    }
    return runs.map(run => ({ text: textOf(run), area: hull(run) }));
  });
}

/** A count above a table ("6/3 Units") is not its name. */
const ONLY_UNITS = /^\d+\/\d+ Units?$/;

/** The heading directly above a box, which may wrap over a few lines. */
function labelAbove(
  box: Area,
  cells: ReturnType<typeof cellLines>,
  maxLines: number,
): string {
  const kept: string[] = [];
  let edge = box.y0;
  while (kept.length < maxLines) {
    const next = cells
      .filter(
        c =>
          midY(c.area) < edge - 2 &&
          edge - midY(c.area) < 18 &&
          overlap(c.area, box) > 0,
      )
      .sort((a, b) => midY(b.area) - midY(a.area))[0];
    if (!next || ONLY_UNITS.test(next.text)) break;
    kept.unshift(next.text);
    edge = midY(next.area);
  }
  return kept.join(' ');
}

/** "2 nd Major:" is set with a raised "nd"; blanks to write on are not text. */
const tidy = (text: string): string =>
  text
    .replace(/^nd 2\b/, '2nd')
    .replace(/\b2 nd\b/, '2nd')
    .replace(/_+/g, '')
    .replace(/[:\s]+$/, '');

export function findBoxes(page: PageContent): FoundBoxes {
  const { words, widgets } = page;
  const texts = widgets.filter(w => !w.check);
  const checks = widgets.filter(w => w.check);
  const joined = joinRows(texts, words);
  // Only the grid has few rows of boxes side by side; the headings can't be
  // asked, since some sheets letter-space them apart ("T erm").
  const layout = words.some(w => w.t === 'Term/Yr')
    ? 'checklist'
    : joined.filter(r => r.length > 1).length > 15
      ? 'table'
      : 'grid';
  const gutter = findGutter(
    words.filter(w => w.y0 > HEADER_BOTTOM),
    page.width,
  );

  const found: FoundBoxes & { rowWords: Set<Word> } = {
    layout,
    gutter,
    rows: [],
    fields: [],
    rowWords: new Set(),
  };
  const field = (box: Widget, label: string): void => {
    const type = box.check
      ? 'check'
      : box.y1 - box.y0 > NOTES_HEIGHT && layout !== 'grid'
        ? 'lines'
        : undefined;
    found.fields.push({
      label: type === 'lines' ? 'Notes' : label,
      area: area(box),
      ...(type ? { type } : {}),
    });
  };
  const cells = cellLines(words);
  const fieldLabel = (box: Widget): string =>
    labelLeft(box, words, widgets, 12) ||
    (layout === 'checklist' ? tidy(labelAbove(box, cells, 1)) : '') ||
    'Units';

  if (layout === 'grid') {
    findGrid(found, page, texts, b => field(b, fieldLabel(b)));
  } else {
    const courseEnds = joined.filter(r => r.length === 3).map(r => r[0].x1);
    const isRow = ([first, ...more]: Widget[]): boolean => {
      if (first.y0 < HEADER_BOTTOM)
        return layout === 'table' && more.length > 0;
      // Two half-unit labs can share one Term and one Grade box; the second
      // then has only its course box.
      return (
        layout === 'checklist' ||
        more.length > 0 ||
        (first.y1 - first.y0 < NOTES_HEIGHT &&
          courseEnds.some(x => Math.abs(x - first.x1) < 5))
      );
    };
    findTableRows(found, page, joined.filter(isRow), b => field(b, 'Units'));
    const parts = found.rows.flatMap(r => Object.values(r.parts));
    for (const b of joined.filter(r => !isRow(r)).flat()) {
      // WPI left a second copy of a box lying on top of another.
      const copy = parts.some(
        p =>
          overlap(p, b) > 0.8 * (b.x1 - b.x0) &&
          midY(b) > p.y0 &&
          midY(b) < p.y1,
      );
      if (!copy) field(b, fieldLabel(b));
    }
  }
  for (const box of checks) {
    const row = found.rows.find(
      r => midY(box) > r.y0 && midY(box) < r.y1 && r.parts.course.x0 < 300,
    );
    field(
      box,
      row
        ? `Row ${row.n}: counted twice`
        : labelLeft(box, words, widgets, 12) || 'Check box',
    );
  }
  found.fields.sort((a, b) => a.area.y0 - b.area.y0 || a.area.x0 - b.area.x0);
  return found;
}

function findTableRows(
  found: FoundBoxes & { rowWords: Set<Word> },
  { words, width }: PageContent,
  rows: readonly Widget[][],
  spare: (box: Widget) => void,
): void {
  const columnOf = (row: readonly Area[]): 0 | 1 =>
    row[row.length - 1].x1 < found.gutter + 4 ? 0 : 1;
  // Where the Grade boxes of each column are, from its ordinary rows, to find
  // the Grade box of a row that has a box too many.
  const gradeOf = ([0, 1] as const).map(column => {
    const usual = rows.filter(r => r.length === 3 && columnOf(r) === column);
    const mid = usual.map(r => (r[2].x0 + r[2].x1) / 2).sort((a, b) => a - b)[
      Math.floor(usual.length / 2)
    ];
    return mid ?? null;
  });

  for (const row of rows) {
    const column = columnOf(row);
    const { y0, y1 } = hull(row);
    let course: Area | undefined;
    const parts: Partial<Record<BoxPart, Area>> = {};

    if (found.layout === 'checklist') {
      const [a, b, c] = row;
      if (row.length >= 3) [course, parts.title, parts.term] = [a, b, c];
      else parts.term = a;
    } else if (row.length === 1) {
      course = row[0];
    } else {
      let boxes = row;
      if (row.length > 3) {
        const mid = gradeOf[column];
        const at =
          mid === null
            ? row.length - 1
            : row.findIndex(b => b.x0 < mid && b.x1 > mid);
        boxes = row.slice(0, at < 0 ? undefined : at + 1);
        row.slice(boxes.length).forEach(spare);
      }
      parts.grade = boxes[boxes.length - 1];
      const before = boxes[boxes.length - 2];
      if (boxes.length >= 3) {
        course = boxes[0];
        parts.term = before;
      } else if (parts.grade.x0 - before.x1 < TOUCHING) {
        parts.term = before;
      } else {
        course = before;
      }
    }

    const left = column === 0 ? 0 : found.gutter - 2;
    const right = column === 0 ? found.gutter + 2 : width;
    const inRow = words.filter(
      w => within(w, { y0, y1 }) && w.x0 >= left && w.x1 <= right + 2,
    );
    for (const w of inRow) found.rowWords.add(w);

    const firstBox = Math.min(...row.map(b => b.x0));
    const printed = inRow.filter(w => w.x0 < firstBox - 2 && /[^_]/.test(w.t));
    const number = groupLines(printed)
      .map(l => l.words[0])
      .map(w => ({ w, m: ROW_NUMBER.exec(w.t) }))
      .find(x => x.m);
    const rest = printed.filter(w => w !== number?.w);

    let blank: 'paper' | undefined;
    if (!course) {
      blank = 'paper';
      const after = Math.max(...printed.map(w => w.x1), left) + 4;
      course = {
        x0: Math.min(after, firstBox - MIN_PAPER),
        x1: firstBox - 2,
        y0,
        y1,
      };
    }
    found.rows.push({
      column,
      y0,
      y1,
      parts: {
        course: area(course),
        ...Object.fromEntries(
          Object.entries(parts).map(([k, v]) => [k, area(v)]),
        ),
      },
      ...(blank ? { blank } : {}),
      n: number?.m?.[1] ?? null,
      text: textOf(rest).replace(/[_\s]+$/, ''),
    });
  }
  found.rows.sort((a, b) => a.column - b.column || a.y0 - b.y0);
}

/**
 * Biomedical Engineering's sheet: a page of separate tables, where each box
 * holds one course and is named by the cell beside or above it.
 */
function findGrid(
  found: FoundBoxes,
  { words }: PageContent,
  widgets: readonly Widget[],
  spare: (box: Widget) => void,
): void {
  const cells = cellLines(words);
  const joined = joinRows(widgets, []);
  for (const box of widgets) {
    if (ANSWER.test(labelLeft(box, words, widgets, 12))) {
      spare(box);
      continue;
    }
    // Boxes stacked under one heading share it.
    let top: Area = box;
    for (;;) {
      const above = widgets.find(
        w =>
          w !== top &&
          Math.abs(w.y1 - top.y0) < 5 &&
          overlap(w, top) > 0.7 * (top.x1 - top.x0),
      );
      if (!above) break;
      top = above;
    }
    const left = box.x1 - box.x0 > 95 ? labelLeft(box, words, widgets, 60) : '';
    const row = joined.find(r => r.includes(box)) ?? [box];
    const text =
      (left && !PRINTED_COURSE.test(left) && left) ||
      labelAbove(top, cells, 3) ||
      labelAbove({ ...top, x0: hull(row).x0, x1: hull(row).x1 }, cells, 3);
    found.rows.push({
      column: 0,
      y0: box.y0,
      y1: box.y1,
      parts: { course: area(box) },
      n: null,
      text,
    });
  }
  for (const cell of cells) {
    if (!PRINTED_COURSE.test(cell.text)) continue;
    if (
      widgets.some(
        w =>
          overlap(w, cell.area) > 0 &&
          midY(cell.area) > w.y0 &&
          midY(cell.area) < w.y1,
      )
    )
      continue;
    const { x0, x1, y0, y1 } = cell.area;
    // Room past the print for the tick, up to the next cell on the line.
    const next = Math.min(
      ...cells
        .filter(c => c.area.x0 > x1 && within(c.area, cell.area))
        .map(c => c.area.x0 - 2),
    );
    found.rows.push({
      column: 0,
      y0,
      y1,
      parts: {
        course: {
          x0: x0 - 2,
          x1: Math.min(x1 + 16, next),
          y0: y0 - 1,
          y1: y1 + 1,
        },
      },
      blank: 'tick',
      n: null,
      text: cell.text,
    });
  }
  // Boxes of one line differ by a point or two in height.
  found.rows.sort((a, b) => a.y0 - b.y0);
  let line = -Infinity;
  const lineOf = new Map(
    found.rows.map(r => [r, (line = r.y0 - line > 5 ? r.y0 : line)]),
  );
  found.rows.sort(
    (a, b) =>
      lineOf.get(a)! - lineOf.get(b)! || a.parts.course.x0 - b.parts.course.x0,
  );
}
