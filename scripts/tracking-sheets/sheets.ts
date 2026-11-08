import type {
  SheetSection,
  SheetSlot,
  TrackingSheet,
} from '../../src/types/trackingSheet';
import type { SheetLink } from './indexPage';
import { isSheetPage, parseSheetPage } from './parseSheet';
import type { SectionDraft } from './parseSheet';
import { normalizeText, slugify } from './text';
import type { PageText } from './types';

/** Bump when parsing changes so every PDF is parsed again. */
export const PARSER_VERSION = 4;

/** Sheets total 15 units; a sheet that prints a slot twice runs a third over. */
const TOTAL_TWELFTHS = 15 * 12;
const TOTAL_SLACK_TWELFTHS = 12;

export interface ParsedEntry {
  id: string;
  program: string;
  concentration: string | null;
  classYear: number;
  url: string;
  page: number;
  sheet: TrackingSheet | null;
  reason?: string;
  warnings?: string[];
}

/**
 * Sheet titles that name a program differently than WPI's index does. Anything
 * else that disagrees is a wrong link on the index page, and is reported
 * rather than shown to students of the wrong program.
 */
const TITLE_ALIASES: Record<string, string[]> = {
  'Aerospace Engineering-Aeronautical': ['AEROSPACE ENGINEERING'],
  'Aerospace Engineering-Astronautical': ['AEROSPACE ENGINEERING'],
  'Financial Technology': ['FINTECH'],
  'Information Systems and Technology': [
    'INFORMATION SYSTEMS AND TECHNOLOGIES',
  ],
  'Management Engineering': ['MGE'],
  'Management Information Systems': ['MIS'],
  'Society Technology Policy': ['SOCIETY TECHNOLOGY AND POLICY STUDIES'],
};

const comparable = (text: string): string =>
  text
    .toUpperCase()
    .replace(/&/g, ' AND ')
    .replace(/\s+W\/.*$/, '')
    .replace(/\s*-\s*FOCUS ON .*$/, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/ MAJOR$/, '')
    .trim();

/** True when the sheet's title is the program the index filed it under. */
export function titleMatchesProgram(program: string, title: string): boolean {
  if (title === '') return true;
  const got = comparable(title);
  return [program, ...(TITLE_ALIASES[program] ?? [])].some(
    name => comparable(name) === got,
  );
}

const SMALL = new Set(['and', 'or', 'of', 'for', 'the', 'in', 'to']);

/** "BIOMEDICAL ENGINEERING" to "Biomedical Engineering"; short words are acronyms ("BME"). */
function titleCase(text: string): string {
  return text
    .split(' ')
    .map((w, i) => {
      const lower = w.toLowerCase();
      if (i > 0 && SMALL.has(lower)) return lower;
      if (w.length <= 3 || /^\(.*\)$/.test(w)) return w;
      return w[0] + lower.slice(1);
    })
    .join(' ');
}

function concentrationOf(title: string): string | null {
  const m = /\bw\/\s+(.+?)\s+CONCENTRATION\b/i.exec(title);
  if (!m) return null;
  return titleCase(normalizeText(m[1]).replace(/\s*\([A-Z]+\)$/, ''));
}

const slotsOf = (s: SheetSection): SheetSlot[] =>
  s.content.filter((c): c is SheetSlot => c.type === 'slot');

const twelfthsOf = (slot: SheetSlot): number => slot.credits / 0.75;

export interface Validation {
  /** The page can't be trusted: the sheet is not emitted. */
  errors: string[];
  /** The sheet disagrees with itself (a header's units against its slots); it is emitted with the note. */
  warnings: string[];
}

export function validate(sections: SectionDraft[]): Validation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (sections.length === 0) return { errors: ['no sections found'], warnings };

  const numbered = sections.flatMap(slotsOf).filter(s => s.n !== null);
  const ints = [...new Set(numbered.map(s => parseInt(s.n ?? '0', 10)))];
  ints.sort((a, b) => a - b);
  if (ints.length === 0 || !ints.every((n, i) => n === i + 1)) {
    errors.push(`slot numbers are not 1..N: ${ints.join(',')}`);
  }
  const unitless = numbered.filter(s => s.credits === 0);
  if (unitless.length > 0) {
    errors.push(`slots without units: ${unitless.map(s => s.n).join(',')}`);
  }
  const total = numbered.reduce((t, x) => t + twelfthsOf(x), 0);
  if (Math.abs(total - TOTAL_TWELFTHS) > TOTAL_SLACK_TWELFTHS) {
    errors.push(`total is ${total / 12} units`);
  }

  for (const s of sections) {
    // "5 units, includes MQP" counts a project that has its own section.
    if (
      s.kind === 'group' ||
      s.twelfths === null ||
      /includ/i.test(s.units ?? '')
    ) {
      continue;
    }
    const own = slotsOf(s).filter(x => x.n !== null);
    if (own.length === 0) continue;
    const sum = own.reduce((t, x) => t + twelfthsOf(x), 0);
    if (sum !== s.twelfths) {
      warnings.push(
        `${s.title}: header says ${s.twelfths / 12} units, slots add up to ${sum / 12}`,
      );
    }
  }
  for (const g of sections.filter(s => s.kind === 'group')) {
    const kids = sections.filter(s => s.group === g.id);
    const sum = kids.reduce((t, k) => t + (k.twelfths ?? 0), 0);
    if (kids.length === 0 || sum !== g.twelfths) {
      warnings.push(
        `${g.title}: header says ${(g.twelfths ?? 0) / 12} units, its sections add up to ${sum / 12}`,
      );
    }
  }
  return { errors, warnings };
}

export function sheetTotalUnits(sheet: TrackingSheet): number {
  return (
    sheet.sections
      .flatMap(slotsOf)
      .filter(s => s.n !== null)
      .reduce((t, x) => t + twelfthsOf(x), 0) / 12
  );
}

/** Every tracking-sheet page of one PDF, as parsed sheets or reasons they could not be. */
export function parseDocument(
  pages: PageText[],
  link: SheetLink,
): ParsedEntry[] {
  const entries: ParsedEntry[] = [];
  const taken = new Set<string>();

  const make = (page: number, concentration: string | null): ParsedEntry => {
    const base = slugify(
      [link.program, concentration, link.classYear].filter(Boolean).join(' '),
    );
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return {
      id,
      program: link.program,
      concentration,
      classYear: link.classYear,
      url: link.url,
      page,
      sheet: null,
    };
  };

  pages.forEach((pageText, i) => {
    if (!isSheetPage(pageText)) return;
    let parsed;
    try {
      parsed = parseSheetPage(pageText);
    } catch (error) {
      const entry = make(i + 1, null);
      entry.reason = `parser error: ${error instanceof Error ? error.message : String(error)}`;
      entries.push(entry);
      return;
    }
    const concentration = concentrationOf(parsed.title);
    const entry = make(i + 1, concentration);
    if (!titleMatchesProgram(link.program, parsed.title)) {
      entry.reason = `index links a sheet titled "${parsed.title}"`;
      entries.push(entry);
      return;
    }
    const { errors, warnings } = validate(parsed.sections);
    const problems = [...parsed.problems, ...errors];
    if (problems.length > 0) {
      entry.reason = problems.join('; ');
      entries.push(entry);
      return;
    }
    if (warnings.length > 0) entry.warnings = warnings;
    entry.sheet = {
      id: entry.id,
      program: link.program,
      concentration,
      classYear: link.classYear,
      title: parsed.title,
      effective: parsed.effective,
      source: { url: link.url, page: i + 1 },
      notes: parsed.notes,
      ...(warnings.length > 0 ? { warnings } : {}),
      sections: parsed.sections.map(withoutDraftFields),
    };
    entries.push(entry);
  });

  if (entries.length === 0) {
    const entry = make(1, null);
    entry.reason = 'no "Program Tracking Sheet" page in the PDF';
    entries.push(entry);
  }
  return entries;
}

function withoutDraftFields(d: SectionDraft): SheetSection {
  const { twelfths: _twelfths, ...section } = d;
  void _twelfths;
  return section;
}
