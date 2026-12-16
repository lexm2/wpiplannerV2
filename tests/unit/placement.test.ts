import { describe, it, expect } from 'vitest';
import { applyMove } from '../../src/services/degree/sheet/placement';
import { LIST, fillSheet } from '../../src/services/degree/sheet/fillSheet';
import { boxAt } from '../../src/services/degree/sheet/boxAt';
import { buildSheetEntries } from '../../src/services/degree/sheet/sheetEntries';
import {
  CS,
  REQ,
  catalogCourse,
  csSheet,
  record,
  scheduled,
  wd,
} from './sheetFixtures';

const entries = buildSheetEntries(
  record([wd('CS 2102', [REQ.cs]), wd('CS 2103', [REQ.cs])]),
  [
    scheduled(catalogCourse('CS', '3733')),
    scheduled(catalogCourse('MA', '2071')),
  ],
  2026,
);
const [first, second, design, algebra] = entries.map(e => e.key);

type Placements = Record<string, string>;
const fillOf = (p: Placements) => fillSheet(csSheet, entries, p);
/** Move a course and read back where everything is. */
function move(p: Placements, entryKey: string, to: string): Placements {
  const fill = fillOf(p);
  const from =
    Object.entries(fill.placed).find(([, e]) => e.key === entryKey)?.[0] ??
    null;
  return applyMove(p, fill, { entryKey, from, to });
}
const boxesOf = (p: Placements) =>
  Object.fromEntries(
    Object.entries(fillOf(p).placed).map(([box, e]) => [e.key, box]),
  );

describe('applyMove', () => {
  it('puts a listed course in an empty box', () => {
    expect(boxesOf(move({}, design, CS.free(1)))).toEqual({
      [first]: CS.cs2000(1),
      [second]: CS.cs2000(2),
      [design]: CS.free(1),
    });
  });

  it('swaps two courses on the sheet', () => {
    const start = move({}, design, CS.free(1));
    expect(boxesOf(move(start, design, CS.cs2000(1)))).toMatchObject({
      [design]: CS.cs2000(1),
      [first]: CS.free(1),
    });
  });

  it('sends the course it replaces to the list when it came from there', () => {
    const after = move(move({}, design, CS.free(1)), algebra, CS.free(1));
    expect(boxesOf(after)[algebra]).toBe(CS.free(1));
    expect(fillOf(after).list.map(e => e.key)).toEqual([design]);
  });

  it('keeps a replaced Workday course off the sheet, not in another row', () => {
    const after = move({}, design, CS.cs2000(1));
    expect(fillOf(after).list.map(e => e.key)).toEqual([first, algebra]);
  });

  it('moves nothing else when a course comes off the sheet', () => {
    const after = move({}, first, LIST);
    expect(boxesOf(after)).toEqual({ [second]: CS.cs2000(2) });
  });

  it('changes nothing for a course put back where it was', () => {
    const start = move({}, design, CS.free(1));
    expect(move(start, design, CS.free(1))).toBe(start);
    expect(move(start, algebra, LIST)).toBe(start);
  });
});

describe('boxAt', () => {
  const row = csSheet.boxes.find(b => b.key === CS.cs2000(2))!;
  const [x, y, w, h] = row.parts.course;

  it('finds a row by any of its parts', () => {
    expect(boxAt(csSheet, x + w / 2, y + h / 2)).toBe(row.key);
    const [gx, gy, gw, gh] = row.parts.grade!;
    expect(boxAt(csSheet, gx + gw / 2, gy + gh / 2)).toBe(row.key);
  });

  it('forgives a near miss, beside the row', () => {
    expect(boxAt(csSheet, x - 6, y + h / 2)).toBe(row.key);
  });

  it('finds nothing far from a box', () => {
    expect(boxAt(csSheet, 300, 20)).toBeNull();
    expect(boxAt(csSheet, -50, -50)).toBeNull();
  });
});
