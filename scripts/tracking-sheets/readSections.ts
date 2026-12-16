/**
 * Reads the text around a sheet's rows: which section each row is under, what
 * the section says it takes, and the numbered notes it refers to. Only what
 * auto-fill needs; the page itself is shown from WPI's PDF.
 */
import type { FoundBoxes } from './findBoxes';
import { groupLines, midY, type Line } from './lines';
import { normalizeText } from './text';
import type { PageContent } from './types';

export interface Section {
  title: string;
  column: 0 | 1;
  y: number;
  /** Its sentences, without headings such as "Depth Component". */
  texts: string[];
  /** Numbers of the notes the header names: "(Notes 1, 2)". */
  noteRefs: number[];
}

interface Note {
  n: number | null;
  text: string;
}

export interface SheetTexts {
  /** The lines above "Program Tracking Sheet". */
  title: string;
  sections: Section[];
  notes: Note[];
}

interface Header {
  title: string;
  rest: string;
  noteRefs: number[];
}

type Piece = { y: number; text: string };

const PARAGRAPH_GAP = 14;
const SMALL_WORDS = new Set([
  'or',
  'and',
  'of',
  'the',
  'a',
  'an',
  'to',
  'in',
  'for',
]);
const TITLE_SMALL = new Set(['w/', 'and', 'or', 'and/or', 'of', 'the', 'a']);

/** Headings every sheet repeats; some follow a sentence with no full stop. */
const BOILERPLATE_HEADING =
  /^(?:Depth Component|Breadth Component|Humanities Elective|Inquiry Seminar or Practicum)\b/;

function parseHeader(text: string): Header | null {
  const m = /^(.*?)\s*\(([^()]*)\)\s*(.*)$/.exec(text);
  if (!m) return null;
  const [, title, paren] = m;
  if (!/\bunits?\b|\d\s*\/\s*\d/i.test(paren)) return null;
  const tokens = title.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;
  const capitals = title.replace(/[^A-Z]/g, '').length;
  if (capitals < 2) return null;
  // Sub-group titles ("Core Aerospace Engineering (11/3 units)") are in title case.
  const allCaps = tokens.every(
    t => TITLE_SMALL.has(t) || /^[A-Z&,'/.-]+$/.test(t),
  );
  if (!allCaps && !isHeadingLike(title, true)) return null;
  if (allCaps && capitals < 3) return null;
  let rest = m[3];
  const noteRefs: number[] = [];
  for (;;) {
    const refs = /^\(\s*Notes?\s+([\d,\s&and]+)\)\s*(.*)$/i.exec(rest);
    if (!refs) break;
    for (const n of refs[1].matchAll(/\d+/g)) noteRefs.push(Number(n[0]));
    rest = refs[2];
  }
  return { title: title.trim(), rest: rest.trim(), noteRefs };
}

function isHeadingLike(text: string, allowCommas = false): boolean {
  const core = text.replace(/\s*\([^)]*\)\s*$/, '');
  if (!core || core.length > 60) return false;
  if (/[.;:!?\d]/.test(core) || (!allowCommas && core.includes(','))) {
    return false;
  }
  const words = core.replace(/,/g, '').split(' ');
  if (words.length > 8) return false;
  return words.every(
    (w, i) => /^[A-Z]/.test(w) || (i > 0 && SMALL_WORDS.has(w)),
  );
}

/** A header that wraps, inside the parenthetical or before it ("(3/3 units MQP; 1/3 unit capstone" / "design)") is one line. */
function mergeWrappedHeaders(lines: Line[]): Line[] {
  const out: Line[] = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const next = lines[i + 1];
    const unclosed =
      /\([^)]*$/.test(line.text) &&
      /^[^a-z(]*\(/.test(line.text) &&
      /\)/.test(next?.text ?? '') &&
      !/\(/.test((next?.text ?? '').split(')')[0]);
    // The title can sit alone with "(6/3 units)" starting the next line.
    const splitTitle =
      next !== undefined &&
      /^\(/.test(next.text) &&
      /\bunits?\b/.test(next.text) &&
      parseHeader(`${line.text} ${next.text}`) !== null;
    if (next && (unclosed || splitTitle)) {
      line = { ...line, text: `${line.text} ${next.text}` };
      i++;
    }
    out.push(line);
  }
  return out;
}

function joinParagraphs(lines: readonly Piece[]): string[] {
  const paragraphs: string[] = [];
  let prev: Piece | null = null;
  for (const line of lines) {
    const startsItem = /^(?:[ivx]+|[a-z]|\d+)\.\s|^[⋅•-]/.test(line.text);
    if (
      prev === null ||
      startsItem ||
      /[.;?!]$/.test(prev.text) ||
      line.y - prev.y > PARAGRAPH_GAP
    ) {
      paragraphs.push(line.text);
    } else {
      // "2000-" / "level": the break fell inside a hyphenated word.
      const joint =
        /\d-$/.test(prev.text) && /^level\b/.test(line.text) ? '' : ' ';
      paragraphs[paragraphs.length - 1] += `${joint}${line.text}`;
    }
    prev = line;
  }
  return paragraphs.map(normalizeText);
}

/** y below which the Name/Class Year/Advisor lines end. */
function bodyTop(page: PageContent): number {
  const marks = page.words.filter(
    w => w.y0 < 150 && /^(?:Advisor(?:\(s\))?:|2nd|Student)$/.test(w.t),
  );
  return Math.max(...marks.map(w => w.y1), 70);
}

export function readSections(
  page: PageContent,
  { gutter, rows, rowWords }: FoundBoxes,
): SheetTexts {
  const top = bodyTop(page);
  const head = groupLines(page.words.filter(w => w.y1 < top - 2)).map(
    l => l.text,
  );
  const at = head.findIndex(l => /Program Tracking Sheet/i.test(l));
  const title = at > 0 ? head.slice(0, at).join(' ') : '';

  const body = page.words.filter(
    w => w.y0 > top - 2 && w.y1 > top && !rowWords.has(w),
  );
  const sections: Section[] = [];
  const notes: { n: number | null; lines: Piece[] }[] = [];
  let section: Section | null = null;
  let para: Piece[] = [];
  const flush = (): void => {
    section?.texts.push(...joinParagraphs(para));
    para = [];
  };

  for (const column of [0, 1] as const) {
    const lines = mergeWrappedHeaders(
      groupLines(
        body.filter(w => ((w.x0 + w.x1) / 2 < gutter ? 0 : 1) === column),
      ),
    );
    const rowYs = rows.filter(r => r.column === column).map(midY);
    let noteMode: 'none' | 'numbered' | 'bare' = 'none';
    let above = -Infinity;

    for (const line of lines) {
      const { text, y } = line;
      // A row between two lines ends the note or the paragraph above it.
      if (rowYs.some(r => r > above && r < y)) {
        flush();
        noteMode = 'none';
      }
      above = y;
      if (/^(?:Course )?Term Grade(?: Units)?$/.test(text)) continue;
      if (/^Revised\b/.test(text) || /^[\d/.\s]+$/.test(text)) continue;

      const header = parseHeader(text);
      if (header) {
        flush();
        noteMode = 'none';
        section = {
          title: header.title,
          column,
          y,
          texts: [],
          noteRefs: header.noteRefs,
        };
        sections.push(section);
        if (header.rest && !/^\*+$/.test(header.rest))
          para.push({ y, text: header.rest });
        continue;
      }

      const bare = /^NOTES?:?$/i.test(text);
      // Before the first section "NOTES:" opens the sheet's general rules instead.
      const inline = section ? /^(?:NOTES|Notes):\s+(.*)$/.exec(text) : null;
      const numbered = /^Notes?\s*(\d+)\s*[:.]\s*(.*)$/i.exec(text);
      if (bare || inline || numbered) {
        noteMode = numbered ? 'numbered' : 'bare';
        const first = numbered?.[2] ?? inline?.[1] ?? '';
        notes.push({
          n: numbered ? Number(numbered[1]) : null,
          lines: first ? [{ y, text: first }] : [],
        });
        continue;
      }
      if (noteMode !== 'none') {
        const item =
          noteMode === 'bare' ? /^(\d+)\.\s+(.*)$/.exec(text) : null;
        if (item)
          notes.push({ n: Number(item[1]), lines: [{ y, text: item[2] }] });
        else notes.at(-1)?.lines.push({ y, text });
        continue;
      }
      if (!section) continue;
      const heading =
        isHeadingLike(text) &&
        (para.length === 0 ||
          /[.;?!]$/.test(para.at(-1)?.text ?? '') ||
          BOILERPLATE_HEADING.test(text));
      if (heading) flush();
      else para.push({ y, text });
    }
    flush();
  }

  return {
    title,
    sections,
    notes: notes.map(n => ({
      n: n.n,
      text: joinParagraphs(n.lines).join('\n'),
    })),
  };
}
