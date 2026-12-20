/**
 * The student's filled-in sheet as a PDF: WPI's own page with everything on
 * the Degree page written into its boxes. Loaded only when someone downloads
 * one, since pdf-lib is large.
 */
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import type {
  BoxPart,
  Rect,
  TrackingSheet,
} from '../../../types/trackingSheet';
import type { SheetFill } from './fillSheet';
import {
  TICK,
  courseWriting,
  fitText,
  tickWriting,
  writtenKey,
} from './writing';

const INK = rgb(0.05, 0.1, 0.35);
const PAPER = rgb(1, 1, 1);
const PAD = 1.5;

/**
 * The built-in fonts only have Western European letters. Anything else loses
 * its accents, or becomes "?", rather than failing the whole download.
 */
function printable(text: string, font: PDFFont): string {
  const known = new Set(font.getCharacterSet());
  const has = (s: string) => [...s].every(c => known.has(c.codePointAt(0)!));
  return [...text.normalize('NFC').replace(/\s+/g, ' ')]
    .map(char => {
      if (has(char)) return char;
      const plain = char.normalize('NFD').replace(/\p{M}/gu, '');
      return plain && has(plain) ? plain : '?';
    })
    .join('');
}

class Pen {
  constructor(
    private readonly page: PDFPage,
    private readonly font: PDFFont,
  ) {}

  /** One line of text, centred in the height of its box. */
  line(raw: string, rect: Rect, align: 'left' | 'right' = 'left'): void {
    const text = printable(raw, this.font);
    if (!text.trim()) return;
    const [left, top, width, height] = rect;
    const size = fitText(text, rect);
    const drawn = this.font.widthOfTextAtSize(text, size);
    this.page.drawText(text, {
      x: align === 'left' ? left + PAD : left + width - PAD - drawn,
      y: this.up(top + height / 2 + size * 0.35),
      size,
      font: this.font,
      color: INK,
    });
  }

  /** A course code at a printed cell's right end, over what is printed there. */
  code(text: string, rect: Rect): void {
    const [left, top, width, height] = rect;
    const drawn =
      this.font.widthOfTextAtSize(
        printable(text, this.font),
        fitText(text, rect),
      ) +
      2 * PAD;
    this.page.drawRectangle({
      x: left + width - drawn,
      // The print hangs lower than the rect, whose top edge is the table's line.
      y: this.up(top + height + 0.8),
      width: drawn,
      height: height - 1.2,
      color: PAPER,
    });
    this.line(text, rect, 'right');
  }

  /** Paragraphs from the top of a box down, wrapped to its width. */
  lines(raw: string, [left, top, width, height]: Rect): void {
    const size = 8;
    const step = size * 1.2;
    const fits = (text: string) =>
      this.font.widthOfTextAtSize(text, size) <= width - 2 * PAD;
    const rows: string[] = [];
    for (const paragraph of raw.split('\n')) {
      let row = '';
      for (const word of printable(paragraph, this.font).split(' ')) {
        const longer = row ? `${row} ${word}` : word;
        if (row && !fits(longer)) {
          rows.push(row);
          row = word;
        } else row = longer;
      }
      rows.push(row);
    }
    rows.slice(0, Math.max(1, Math.floor(height / step))).forEach((row, i) =>
      this.page.drawText(row, {
        x: left + PAD,
        y: this.up(top + PAD + size * 0.8 + i * step),
        size,
        font: this.font,
        color: INK,
      }),
    );
  }

  /** A check mark in the box's right end, clear of the printed course. */
  tick([left, top, width, height]: Rect): void {
    const size = Math.min(width, height) * 0.7;
    const x = left + width - size - PAD;
    const y = top + (height - size) / 2;
    const at = (dx: number, dy: number) => ({
      x: x + dx * size,
      y: this.up(y + dy * size),
    });
    const stroke = { thickness: 1.1, color: INK };
    this.page.drawLine({
      start: at(0.05, 0.55),
      end: at(0.35, 0.9),
      ...stroke,
    });
    this.page.drawLine({ start: at(0.35, 0.9), end: at(0.95, 0.1), ...stroke });
  }

  /** The sheet measures down from the top; a PDF measures up. */
  private up(y: number): number {
    return this.page.getHeight() - y;
  }
}

export async function filledPdf(
  pdf: Uint8Array,
  sheet: TrackingSheet,
  fill: SheetFill,
  written: Record<string, string>,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdf);
  const pen = new Pen(
    doc.getPage(0),
    await doc.embedFont(StandardFonts.Helvetica),
  );

  for (const box of sheet.boxes) {
    const entry = fill.placed[box.key];
    const { course } = box.parts;
    if (box.blank === 'tick') {
      const text = entry
        ? tickWriting(box, entry)
        : (written[writtenKey(box.key, 'course')] ?? '');
      if (text && text !== TICK) pen.code(text, course);
      else if (entry || text) pen.tick(course);
      continue;
    }
    const texts = entry ? courseWriting(entry) : null;
    for (const [part, rect] of Object.entries(box.parts) as [BoxPart, Rect][])
      pen.line(
        texts ? texts[part] : (written[writtenKey(box.key, part)] ?? ''),
        rect,
      );
  }

  for (const { key, rect, type } of sheet.fields) {
    const text = written[key];
    if (!text) continue;
    if (type === 'check') pen.tick(rect);
    else if (type === 'lines') pen.lines(text, rect);
    else pen.line(text, rect);
  }
  return doc.save();
}
