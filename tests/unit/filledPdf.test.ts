// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { extractPages } from '../../scripts/tracking-sheets/extractPages';
import type { Word } from '../../scripts/tracking-sheets/types';
import { filledPdf } from '../../src/services/degree/sheet/filledPdf';
import { fillSheet } from '../../src/services/degree/sheet/fillSheet';
import { buildSheetEntries } from '../../src/services/degree/sheet/sheetEntries';
import { TICK, writtenKey } from '../../src/services/degree/sheet/writing';
import type { Rect, TrackingSheet } from '../../src/types/trackingSheet';
import { CS, REQ, bmeSheet, csSheet, record, wd } from './sheetFixtures';

async function blankPage(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  return doc.save();
}

/** The filled page's words, read back out of the PDF. */
async function wordsOf(
  sheet: TrackingSheet,
  courses: Parameters<typeof record>[0],
  written: Record<string, string> = {},
  placed: Record<string, string> = {},
): Promise<Word[]> {
  const entries = buildSheetEntries(record(courses), [], null);
  const fill = fillSheet(sheet, entries, placed, written);
  const out = await filledPdf(await blankPage(), sheet, fill, written);
  return (await extractPages(out))[0].words;
}

const inside = (words: Word[], [left, top, width, height]: Rect): string =>
  words
    .filter(w => {
      const y = (w.y0 + w.y1) / 2;
      return (
        w.x0 >= left && w.x1 <= left + width && y >= top && y <= top + height
      );
    })
    .map(w => w.t)
    .join(' ');
const partsOf = (sheet: TrackingSheet, key: string) =>
  sheet.boxes.find(b => b.key === key)!.parts;

describe('filledPdf', () => {
  it('writes a course across its own row and nowhere else', async () => {
    const words = await wordsOf(csSheet, [wd('CS 3013', [REQ.cs])]);
    const { course, term, grade } = partsOf(csSheet, CS.systems);
    expect(inside(words, course)).toBe('CS 3013');
    expect(inside(words, term!)).toBe("A '25");
    expect(inside(words, grade!)).toBe('A');
    expect(words.map(w => w.t).join(' ')).toBe("CS 3013 A '25 A");
  });

  it('writes what the student typed, in rows and in the header', async () => {
    const words = await wordsOf(csSheet, [], {
      'name/1': 'Gompei the Goat',
      [writtenKey(CS.free(1), 'course')]: 'Study abroad',
    });
    expect(inside(words, csSheet.fields[0].rect)).toBe('Gompei the Goat');
    expect(inside(words, partsOf(csSheet, CS.free(1)).course)).toBe(
      'Study abroad',
    );
  });

  it('ticks a printed course without writing over it', async () => {
    const tick = 'ma-1021-or-equiv/1';
    const { course } = partsOf(bmeSheet, tick);
    const printed = await wordsOf(bmeSheet, [wd('MA 1021', [REQ.math])]);
    expect(inside(printed, course)).toBe('');
    const byHand = await wordsOf(bmeSheet, [], {
      [writtenKey(tick, 'course')]: TICK,
    });
    expect(byHand).toEqual([]);
  });

  it('names a course standing in for the printed one', async () => {
    const tick = 'ma-1021-or-equiv/1';
    const words = await wordsOf(
      bmeSheet,
      [wd('MA 1033', [REQ.math])],
      {},
      { 'wd:MA 1033|2025 Fall A Term': tick },
    );
    expect(inside(words, partsOf(bmeSheet, tick).course)).toBe('MA 1033');
  });

  it('survives letters the font does not have', async () => {
    const words = await wordsOf(csSheet, [], { 'name/1': 'Zoë Nguyễn 王' });
    expect(inside(words, csSheet.fields[0].rect)).toBe('Zoë Nguyen ?');
  });

  it('wraps a notes box to its width', async () => {
    const rect: Rect = [100, 100, 80, 60];
    const sheet: TrackingSheet = {
      ...csSheet,
      boxes: [],
      fields: [{ key: 'notes/1', label: 'Notes', rect, type: 'lines' }],
    };
    const words = await wordsOf(sheet, [], {
      'notes/1': 'one two three four five six seven\neight',
    });
    expect(inside(words, rect)).toBe('one two three four five six seven eight');
    expect(new Set(words.map(w => Math.round(w.y0))).size).toBeGreaterThan(2);
  });
});
