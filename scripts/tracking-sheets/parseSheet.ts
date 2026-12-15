import type {
  SectionKind,
  SheetNote,
  SheetSection,
  SheetSlot,
  SheetText,
} from '../../src/types/trackingSheet';
import { normalizeText, slugify } from './text';
import type { PageText, Word } from './types';
import { headerTwelfths, labelTwelfths, twelfthsToCredits } from './units';

interface Line {
  y: number;
  x0: number;
  x1: number;
  words: Word[];
  text: string;
}

interface Header {
  title: string;
  units: string;
  rest: string;
  noteRefs: number[];
}

type Event =
  | { k: 'header'; line: Line; header: Header }
  | {
      k: 'slot';
      line: Line;
      n: string;
      hint: string[];
      term: string | null;
      units: string | null;
      hintParts: Array<{ y: number; text: string }>;
    }
  | { k: 'units'; line: Line; tokens: string[] }
  | { k: 'merged' }
  | { k: 'text'; line: Line; text: string; units: string | null }
  | { k: 'note'; line: Line; n: number | null; start: boolean; text: string };

export interface SectionDraft extends SheetSection {
  /** Twelfths the header states, null when it states none. */
  twelfths: number | null;
}

export interface ParsedPage {
  title: string;
  effective: string | null;
  notes: SheetNote[];
  sections: SectionDraft[];
  problems: string[];
}

const UNITS_TOKEN = /^\d+\/\d+$/;
const SLOT_NUMBER = /^(\d{1,2}(?:\.\d)?)\.?$/;
const TERM_HINT = /^(?:A|B|C|D|AY)$/;
const TERM_YEAR = /^['‘’]\d\d$/;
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

/** Bulleted and lettered list items are section text, never a slot's hint. */
const LIST_ITEM = /^(?:- |(?:[ivx]+|[a-z])\.\s)/;

const LINE_TOLERANCE = 2.5;
const PARAGRAPH_GAP = 14;
/** How far a wrapped hint line may sit from the slot number it belongs to. */
const HINT_REACH = 16;
/** Largest gap between two lines of one wrapped hint. */
const CHAIN_GAP = 13;

export function isSheetPage(page: PageText): boolean {
  const text = groupLines(page.words.filter(w => w.y1 < 110))
    .map(l => l.text)
    .join(' ');
  if (/Program Tracking Sheet/i.test(text)) return true;
  // One sheet (Policy Studies 2028) lost its title but keeps the form fields
  // and rules block that no template or checklist page has.
  const all = page.words.map(w => w.t).join(' ');
  return /Residency Req/.test(all) && /Class Year:/.test(all);
}

function groupLines(words: Word[]): Line[] {
  const sorted = [...words].sort(
    (a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2 || a.x0 - b.x0,
  );
  const groups: Word[][] = [];
  let anchor = -Infinity;
  for (const w of sorted) {
    const c = (w.y0 + w.y1) / 2;
    if (groups.length > 0 && Math.abs(c - anchor) <= LINE_TOLERANCE) {
      groups.at(-1)?.push(w);
    } else {
      groups.push([w]);
      anchor = c;
    }
  }
  return groups.map(g => {
    const ws = g.sort((a, b) => a.x0 - b.x0);
    const ys = ws.map(w => (w.y0 + w.y1) / 2);
    return {
      y: ys.reduce((a, b) => a + b, 0) / ys.length,
      x0: ws[0].x0,
      x1: Math.max(...ws.map(w => w.x1)),
      words: ws,
      text: normalizeText(ws.map(w => w.t).join(' ')),
    };
  });
}

/** The x with the least text across it, searched near the page middle. */
function findGutter(words: Word[], width: number): number {
  let best = width / 2;
  let bestCover = Infinity;
  for (let x = width * 0.4; x <= width * 0.6; x++) {
    const cover = words.filter(w => w.x0 < x && w.x1 > x).length;
    if (
      cover < bestCover ||
      (cover === bestCover &&
        Math.abs(x - width / 2) < Math.abs(best - width / 2))
    ) {
      bestCover = cover;
      best = x;
    }
  }
  return best;
}

/** y below which the Name/Class Year/Advisor lines end. */
function bodyTop(words: Word[]): number {
  const marks = words.filter(
    w => w.y0 < 150 && /^(?:Advisor(?:\(s\))?:|2nd|Student)$/.test(w.t),
  );
  return Math.max(...marks.map(w => w.y1), 70);
}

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
  return {
    title: title.trim(),
    units: paren.trim(),
    rest: rest.trim(),
    noteRefs,
  };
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
      line = {
        y: line.y,
        x0: line.x0,
        x1: Math.max(line.x1, next.x1),
        words: [...line.words, ...next.words],
        text: `${line.text} ${next.text}`,
      };
      i++;
    }
    out.push(line);
  }
  return out;
}

/** Classifies each line of one column; hint wrapping and notes are settled here. */
function columnEvents(
  lines: Line[],
  state: { next: number; seenHeader: boolean },
): Event[] {
  const colLeft = Math.min(...lines.map(l => l.x0));
  const colRight = Math.max(...lines.map(l => l.x1));
  const unitsFrom = colRight - 45;

  const events: Event[] = [];
  let noteMode: 'none' | 'numbered' | 'bare' = 'none';

  for (const line of mergeWrappedHeaders(lines)) {
    const text = line.text;
    if (/^Course Term Grade Units$/.test(text) || /^Revised\b/.test(text)) {
      continue;
    }

    const header = parseHeader(text);
    if (header) {
      state.seenHeader = true;
      noteMode = 'none';
      events.push({ k: 'header', line, header });
      continue;
    }

    if (/^NOTES?:?$/i.test(text)) {
      noteMode = 'bare';
      events.push({ k: 'note', line, n: null, start: true, text: '' });
      continue;
    }
    // Before the first section "NOTES:" opens the sheet's general rules instead.
    const inline = state.seenHeader
      ? /^(?:NOTES|Notes):\s+(.*)$/.exec(text)
      : null;
    if (inline) {
      noteMode = 'bare';
      events.push({ k: 'note', line, n: null, start: true, text: inline[1] });
      continue;
    }
    const numbered = /^Notes?\s*(\d+)\s*[:.]\s*(.*)$/i.exec(text);
    if (numbered) {
      noteMode = 'numbered';
      events.push({
        k: 'note',
        line,
        n: Number(numbered[1]),
        start: true,
        text: numbered[2],
      });
      continue;
    }

    const first = line.words[0];
    const num = SLOT_NUMBER.exec(first.t);
    const unitWords = line.words.filter(
      w => UNITS_TOKEN.test(w.t) && w.x0 >= unitsFrom,
    );

    if (noteMode === 'bare') {
      const item = /^(\d+)\.\s+(.*)$/.exec(text);
      events.push(
        item
          ? { k: 'note', line, n: Number(item[1]), start: true, text: item[2] }
          : { k: 'note', line, n: null, start: false, text },
      );
      continue;
    }

    if (num && first.x0 <= colLeft + 30) {
      const n = num[1];
      // Footnote paragraphs start with a number too; a slot is short or has units.
      const int = parseInt(n, 10);
      const isSlot =
        unitWords.length > 0 || line.words.length <= 9 || int === state.next;
      if (isSlot) {
        state.next = Math.max(state.next, int + 1);
        noteMode = 'none';
        const rest = line.words.slice(1);
        const unitWord = unitWords.at(-1);
        const hint: string[] = [];
        let term: string | null = null;
        for (let i = 0; i < rest.length; i++) {
          const w = rest[i];
          if (w === unitWord) continue;
          if (
            (TERM_HINT.test(w.t) && TERM_YEAR.test(rest[i + 1]?.t ?? '')) ||
            (i > 0 && TERM_YEAR.test(w.t) && TERM_HINT.test(rest[i - 1].t))
          ) {
            term = term === null ? w.t : `${term} ${w.t}`;
            continue;
          }
          hint.push(w.t);
        }
        events.push({
          k: 'slot',
          line,
          n,
          hint,
          term,
          units: unitWord?.t ?? null,
          hintParts: [],
        });
        continue;
      }
    }

    if (line.words.every(w => UNITS_TOKEN.test(w.t))) {
      noteMode = 'none';
      events.push({ k: 'units', line, tokens: line.words.map(w => w.t) });
      continue;
    }

    if (noteMode === 'numbered') {
      events.push({ k: 'note', line, n: null, start: false, text });
      continue;
    }

    // A wrapped hint's last line carries the cell's units.
    const trailing =
      unitWords.at(-1) === line.words.at(-1) ? unitWords.at(-1) : undefined;
    events.push({
      k: 'text',
      line,
      text: trailing
        ? line.words
            .filter(w => w !== trailing)
            .map(w => w.t)
            .join(' ')
        : text,
      units: trailing?.t ?? null,
    });
  }

  attachBulletText(events);
  markHintCandidates(events);
  return events;
}

/**
 * A bullet can sit a hair above its text, so the two read as separate lines
 * and the text can pass for a hint. Join them.
 */
function attachBulletText(events: Event[]): void {
  events.forEach((ev, i) => {
    const next = events[i + 1];
    if (ev.k !== 'text' || ev.text !== '-') return;
    if (next?.k === 'slot' && next.hint.length > 0) {
      const first = next.line.words.find(w => w.t === next.hint[0]);
      if (!first || first.x0 - ev.line.x1 > 15) return;
      events[i] = { ...ev, text: `- ${next.hint.join(' ')}` };
      next.hint = [];
    } else if (next?.k === 'text' && next.line.x0 - ev.line.x1 <= 15) {
      events[i] = { ...ev, text: `- ${next.text}`, units: next.units };
      events[i + 1] = { k: 'merged' };
    }
  });
}

/**
 * A cell's hint can wrap above and below the number (the number is centred
 * vertically), so a wrapped line belongs to the nearest slot, not the previous
 * one. Only lines in the hint column qualify; text at the column's left edge
 * is section text.
 */
function markHintCandidates(events: Event[]): void {
  const hintStarts: number[] = [];
  for (const ev of events) {
    if (ev.k === 'slot' && ev.hint.length > 0) {
      const w = ev.line.words.find(x => x.t === ev.hint[0]);
      if (w) hintStarts.push(w.x0);
    }
  }
  if (hintStarts.length === 0) return;
  const hintX = Math.min(...hintStarts) - 3;

  let segment: number[] = [];
  const flush = (): void => {
    const slots = segment.filter(i => events[i].k === 'slot');
    // Hint lines wrapped past HINT_REACH still belong to the slot they follow
    // while they stay packed together.
    let owner: Event | null = null;
    let ownerY = 0;
    for (const i of segment) {
      const ev = events[i];
      if (ev.k === 'slot') {
        owner = ev;
        ownerY = ev.line.y;
        continue;
      }
      if (ev.k === 'units' || ev.k === 'merged') continue;
      if (ev.k !== 'text' || ev.line.x0 < hintX || LIST_ITEM.test(ev.text)) {
        owner = null;
        continue;
      }
      let best: Event | null = null;
      let bestDist = HINT_REACH;
      for (const j of slots) {
        const slot = events[j];
        if (slot.k !== 'slot') continue;
        const d = Math.abs(slot.line.y - ev.line.y);
        if (d <= bestDist) {
          bestDist = d;
          best = slot;
        }
      }
      if (!best && owner && ev.line.y - ownerY <= CHAIN_GAP) best = owner;
      if (best?.k === 'slot') {
        best.hintParts.push({ y: ev.line.y, text: ev.text });
        if (ev.units && !best.units) best.units = ev.units;
        events[i] = { k: 'merged' };
        owner = best;
        ownerY = ev.line.y;
      } else {
        owner = null;
      }
    }
    segment = [];
  };
  events.forEach((ev, i) => {
    if (ev.k === 'header') flush();
    segment.push(i);
  });
  flush();
}

function joinParagraphs(lines: Array<{ y: number; text: string }>): string[] {
  const paragraphs: string[] = [];
  let prev: { y: number; text: string } | null = null;
  for (const line of lines) {
    const startsItem = /^(?:[ivx]+|[a-z]|\d+)\.\s|^[⋅•-]/.test(line.text);
    if (prev === null) {
      paragraphs.push(line.text);
      prev = line;
      continue;
    }
    const newParagraph =
      startsItem ||
      /[.;?!]$/.test(prev.text) ||
      line.y - prev.y > PARAGRAPH_GAP;
    if (newParagraph) paragraphs.push(line.text);
    else {
      // "2000-" / "level": the break fell inside a hyphenated word.
      const joint =
        /\d-$/.test(prev.text) && /^level\b/.test(line.text) ? '' : ' ';
      paragraphs[paragraphs.length - 1] += `${joint}${line.text}`;
    }
    prev = line;
  }
  return paragraphs.map(normalizeText);
}

const isWpe = (title: string): boolean =>
  /WELLNESS|PHYSICAL EDUCATION/.test(title);

const kindOf = (title: string): SectionKind => {
  if (isWpe(title)) return 'wpe';
  if (/INTERACTIVE QUALIFYING/.test(title)) return 'iqp';
  if (/MAJOR QUALIFYING/.test(title)) return 'mqp';
  if (/^SOCIAL SCIENCES?$/.test(title)) return 'social_science';
  if (/^FREE ELECTIVES/.test(title)) return 'free_electives';
  if (/^HUMANITIES AND ARTS( REQUIREMENT)?$/.test(title)) return 'hua';
  return 'major';
};

interface Draft {
  header: Header;
  column: 0 | 1;
  splitAt?: number;
  content: Array<SheetText | SheetSlot>;
  para: Array<{ y: number; text: string }>;
  looseUnits: string[];
  /** Slots still waiting for their units, in order. */
  missing: SheetSlot[];
}

function flushParagraph(d: Draft): void {
  if (d.para.length === 0) return;
  for (const text of joinParagraphs(d.para)) {
    d.content.push({ type: 'text', text });
  }
  d.para = [];
}

const makeSlot = (
  n: string | null,
  hint: string | null,
  term: string | null,
  units: string | null,
): SheetSlot => ({
  type: 'slot',
  n,
  hint: hint ? normalizeText(hint) : null,
  termHint: term ? normalizeText(term) : null,
  credits: 0,
  unitsLabel: units ?? '',
});

function setUnits(slot: SheetSlot, label: string): void {
  slot.unitsLabel = label;
  slot.credits = twelfthsToCredits(labelTwelfths(label) ?? 0);
}

function finalizeUnits(d: Draft): void {
  const slots = d.content.filter((c): c is SheetSlot => c.type === 'slot');
  // The WPE line is one printed number with four unit lines beside it.
  if (isWpe(d.header.title) && slots.length <= 1) {
    const base = slots[0]?.n ?? '7';
    if (!base.includes('.')) {
      const all = [
        ...(slots[0]?.unitsLabel ? [slots[0].unitsLabel] : []),
        ...d.looseUnits,
      ];
      if (all.length > 1) {
        const expanded = all.map((label, i) => {
          const s = makeSlot(`${base}.${i + 1}`, null, null, label);
          setUnits(s, label);
          return s;
        });
        const at = slots[0] ? d.content.indexOf(slots[0]) : d.content.length;
        d.content.splice(at, slots[0] ? 1 : 0, ...expanded);
        d.looseUnits = [];
        return;
      }
    }
  }
  const unattached: string[] = [];
  for (const label of d.looseUnits) {
    const target = d.missing.shift();
    if (target) setUnits(target, label);
    else unattached.push(label);
  }
  d.looseUnits = [];

  // A few sheets print no units on a slot; one third is the only reading that
  // keeps the section equal to its header, so take it only then.
  const header = headerTwelfths(d.header.units);
  if (d.missing.length > 0 && header !== null) {
    const have = slots
      .filter(s => s.n !== null && s.credits > 0)
      .reduce((t, s) => t + s.credits / 0.75, 0);
    const third = labelTwelfths('1/3') ?? 0;
    if (have + d.missing.length * third === header) {
      for (const slot of d.missing) setUnits(slot, '1/3');
      d.missing = [];
    }
  }

  // Unit lines with no numbered slot beside them are extra, unnumbered lines.
  for (const label of unattached) {
    const extra = makeSlot(null, null, null, label);
    setUnits(extra, label);
    d.content.push(extra);
  }
}

export function parseSheetPage(page: PageText): ParsedPage {
  const problems: string[] = [];
  const top = bodyTop(page.words);
  const head = page.words.filter(w => w.y1 < top - 2);
  const headLines = groupLines(head).map(l => normalizeText(l.text));
  const trackingAt = headLines.findIndex(l =>
    /Program Tracking Sheet/i.test(l),
  );
  const title = trackingAt > 0 ? headLines.slice(0, trackingAt).join(' ') : '';
  const effective = headLines.find(l => /^Effective\b/i.test(l)) ?? null;

  const body = page.words.filter(w => w.y0 > top - 2 && w.y1 > top);
  const gutter = findGutter(body, page.width);
  const columns = [0, 1].map(col =>
    groupLines(body.filter(w => ((w.x0 + w.x1) / 2 < gutter ? 0 : 1) === col)),
  );

  const state = { next: 1, seenHeader: false };
  const drafts: Draft[] = [];
  const noteLines: Array<{
    n: number | null;
    lines: Array<{ y: number; text: string }>;
  }> = [];
  const preamble: Array<{ y: number; text: string }> = [];
  let cur: Draft | null = null;

  for (const col of [0, 1] as const) {
    if (columns[col].length === 0) continue;
    const events = columnEvents(columns[col], state);
    let continued = false;
    for (const ev of events) {
      if (ev.k === 'header') {
        if (cur) flushParagraph(cur);
        cur = {
          header: ev.header,
          column: col,
          content: [],
          para: [],
          looseUnits: [],
          missing: [],
        };
        drafts.push(cur);
        continued = true;
        if (ev.header.rest && !/^\*+$/.test(ev.header.rest)) {
          cur.para.push({ y: ev.line.y, text: ev.header.rest });
        }
        continue;
      }
      if (ev.k === 'note') {
        const last = noteLines.at(-1);
        const piece = ev.text ? [{ y: ev.line.y, text: ev.text }] : [];
        if (ev.start || !last) noteLines.push({ n: ev.n, lines: piece });
        else last.lines.push(...piece);
        continue;
      }
      if (!cur) {
        if (ev.k === 'text') preamble.push({ y: ev.line.y, text: ev.text });
        else if (ev.k !== 'merged') {
          problems.push(`${ev.k} line before any section: ${ev.line.text}`);
        }
        continue;
      }
      if (col === 1 && !continued) {
        continued = true;
        flushParagraph(cur);
        cur.splitAt = cur.content.length;
      }
      if (ev.k === 'text') {
        const heading =
          isHeadingLike(ev.text) &&
          (cur.para.length === 0 ||
            /[.;?!]$/.test(cur.para.at(-1)?.text ?? '') ||
            BOILERPLATE_HEADING.test(ev.text));
        if (heading) {
          flushParagraph(cur);
          cur.content.push({ type: 'heading', text: normalizeText(ev.text) });
        } else {
          cur.para.push({ y: ev.line.y, text: ev.text });
        }
      } else if (ev.k === 'slot') {
        flushParagraph(cur);
        const parts = [
          ...ev.hintParts,
          { y: ev.line.y, text: ev.hint.join(' ') },
        ]
          .filter(p => p.text)
          .sort((a, b) => a.y - b.y);
        const slot = makeSlot(
          ev.n,
          parts.map(p => p.text).join(' '),
          ev.term,
          ev.units,
        );
        if (ev.units) setUnits(slot, ev.units);
        else cur.missing.push(slot);
        cur.content.push(slot);
      } else if (ev.k === 'units') {
        cur.looseUnits.push(...ev.tokens);
      }
    }
  }
  if (cur) flushParagraph(cur);

  const general: SheetNote[] = [];
  for (const text of joinParagraphs(preamble)) {
    // The sheets run these rules together in one block.
    for (const piece of text
      .replace(/^NOTES:\s*/i, '')
      .split(/(?=Residency Req\.|No course should)/)) {
      if (piece.trim()) general.push({ n: null, text: piece.trim() });
    }
  }

  for (const d of drafts) finalizeUnits(d);

  return {
    title,
    effective,
    notes: [
      ...general,
      ...noteLines
        .map(n => ({ n: n.n, text: joinParagraphs(n.lines).join('\n') }))
        // A stray bullet or blank form line under NOTES leaves an empty
        // note, which the page would show as a dangling separator.
        .filter(n => n.text.trim()),
    ],
    sections: assignGroups(drafts),
    problems,
  };
}

function assignGroups(drafts: Draft[]): SectionDraft[] {
  const used = new Map<string, number>();
  const sections: SectionDraft[] = drafts.map((d, i) => {
    const next = drafts[i + 1];
    const isGroup =
      d.content.length === 0 && d.para.length === 0 && next !== undefined;
    const title = normalizeText(d.header.title);
    const base = slugify(title) || 'section';
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    const section: SectionDraft = {
      id: count === 1 ? base : `${base}-${count}`,
      title,
      units: normalizeText(d.header.units),
      // Only the first is the institutional requirement; the HUA major repeats the title.
      kind: isGroup
        ? 'group'
        : count > 1 && kindOf(d.header.title) === 'hua'
          ? 'major'
          : kindOf(d.header.title),
      column: d.column,
      content: d.content,
      twelfths: headerTwelfths(d.header.units),
    };
    if (d.splitAt !== undefined) section.splitAt = d.splitAt;
    if (d.header.noteRefs.length > 0) section.noteRefs = d.header.noteRefs;
    return section;
  });

  let open: { id: string; left: number } | null = null;
  for (const s of sections) {
    if (s.kind === 'group') {
      open = { id: s.id, left: s.twelfths ?? 0 };
      continue;
    }
    if (open) {
      s.group = open.id;
      open.left -= s.twelfths ?? 0;
      if (open.left <= 0) open = null;
    }
  }
  return sections;
}
