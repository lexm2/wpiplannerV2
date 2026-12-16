import type {
  BoxKind,
  Rect,
  RuleSource,
  SheetBox,
  SlotAccepts,
  TrackingSheet,
  TrackingSheetIndexEntry,
} from '../../src/types/trackingSheet';
import {
  acceptsFromHint,
  acceptsFromNamedArea,
  acceptsFromSection,
  onlyListsDepartments,
  withSectionLimits,
  type DepartmentNames,
} from './accepts';
import { findBoxes, type FoundRow } from './findBoxes';
import type { SheetLink } from './indexPage';
import { groupLines } from './lines';
import { readSections, type Section } from './readSections';
import { normalizeText, slugify } from './text';
import type { PageContent } from './types';

/** Bump when reading changes so every PDF is read again. */
export const READER_VERSION = 6;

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

function kindOf(title: string): BoxKind {
  const t = title.toUpperCase();
  if (/WELLNESS|PHYSICAL EDUCATION/.test(t)) return 'wpe';
  if (/INTERACTIVE QUALIFYING|^IQP\b/.test(t)) return 'iqp';
  if (/MAJOR QUALIFYING|^MQP\b/.test(t)) return 'mqp';
  if (/^SOCIAL SCIENCES?$/.test(t)) return 'social_science';
  if (/^(?:WPI )?FREE ELECTIVES?\b/.test(t)) return 'free_electives';
  if (/^HUMANITIES (?:AND ARTS|REQ)/.test(t)) return 'hua';
  return 'major';
}

/**
 * "MQP" or "IQP" when that is all a row prints, optionally after a department
 * ("AE MQP"). Such a row holds a project whatever section it is in: Computer
 * Science prints its MQP rows inside the COMPUTER SCIENCE section.
 */
function projectRow(text: string): BoxKind | null {
  const m = /^(?:[A-Z]{2,4} )?(MQP|IQP)$/.exec(text.toUpperCase());
  return m ? (m[1] === 'MQP' ? 'mqp' : 'iqp') : null;
}

const hundredth = (n: number): number => Math.round(n * 100) / 100;
const rect = (a: { x0: number; x1: number; y0: number; y1: number }): Rect => [
  hundredth(a.x0),
  hundredth(a.y0),
  hundredth(a.x1 - a.x0),
  hundredth(a.y1 - a.y0),
];

/** Adds "/2", "/3" where a key repeats, so the first keeps its plain name. */
function counter(): (base: string) => string {
  const used = new Map<string, number>();
  return base => {
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return `${base}/${n}`;
  };
}

/** A page's boxes, and the title it prints. */
export function readSheet(
  page: PageContent,
  departments: DepartmentNames,
): { title: string; sheet: Omit<TrackingSheet, 'id' | 'pdf'> } {
  const found = findBoxes(page);
  const { title, sections, notes } = readSections(page, found);
  const noteText = notes.map(n => n.text).join(' ');
  const firstHua = sections.find(s => kindOf(s.title) === 'hua');

  const sectionOf = (row: FoundRow): Section | undefined =>
    sections
      .filter(
        s => s.column < row.column || (s.column === row.column && s.y < row.y1),
      )
      .at(-1);
  const sectionKind = (s: Section): BoxKind => {
    const kind = kindOf(s.title);
    // Only the first is WPI's requirement; the Humanities major repeats the title.
    return kind === 'hua' && s !== firstHua ? 'major' : kind;
  };

  const boxKey = counter();
  const boxes = found.rows.map((row): SheetBox => {
    const section = found.layout === 'grid' ? undefined : sectionOf(row);
    const project = projectRow(row.text);
    const kind = project ?? (section ? sectionKind(section) : kindOf(row.text));
    const reads = !project && row.text && (row.blank === 'tick' || section);
    const hint = reads
      ? acceptsFromHint(row.text, departments.codes)
      : undefined;
    const printed =
      hint && section
        ? withSectionLimits(hint, section, notes, departments.codes)
        : hint;
    const area =
      reads && !hint
        ? acceptsFromNamedArea(row.text, noteText, departments.codes)
        : undefined;
    const listed =
      project || !section
        ? undefined
        : acceptsFromSection(section, notes, departments);
    const accepts: SlotAccepts | undefined = project
      ? undefined
      : (printed ??
        area ??
        listed ??
        (kind === 'wpe' ? { departments: ['WPE'] } : undefined));
    const rule: RuleSource | undefined = printed
      ? 'row'
      : area
        ? 'area'
        : !accepts || (row.text && kind !== 'wpe')
          ? undefined
          : kind === 'wpe' ||
              kind === 'social_science' ||
              (section && onlyListsDepartments(section))
            ? 'list'
            : 'section';
    const name = section ? normalizeText(section.title) : '';
    const { course, title: titleBox, term, grade } = row.parts;
    return {
      key: boxKey(
        [name, row.text].map(slugify).filter(Boolean).join('/') || 'box',
      ),
      label: [row.n ? `Row ${row.n}` : '', name, row.text]
        .filter(Boolean)
        .join(', '),
      parts: {
        course: rect(course),
        ...(titleBox ? { title: rect(titleBox) } : {}),
        ...(term ? { term: rect(term) } : {}),
        ...(grade ? { grade: rect(grade) } : {}),
      },
      ...(row.blank ? { blank: row.blank } : {}),
      kind,
      ...(accepts ? { accepts } : {}),
      ...(rule ? { rule } : {}),
    };
  });

  const fieldKey = counter();
  return {
    title,
    sheet: {
      width: page.width,
      height: page.height,
      boxes,
      fields: found.fields.map(f => ({
        key: fieldKey(slugify(f.label.replace(/^(Class Year).*/, '$1'))),
        label: f.label,
        rect: rect(f.area),
        ...(f.type ? { type: f.type } : {}),
      })),
      links: page.links.map(l => ({ url: l.url, rect: rect(l) })),
    },
  };
}

/** Fewer boxes than this is a form or a term plan, not a checklist. */
const FEWEST_BOXES = 30;

function isTrackingSheet(page: PageContent): boolean {
  const text = groupLines(page.words.filter(w => w.y1 < 110))
    .map(l => l.text)
    .join(' ');
  if (/Program Tracking Sheet/i.test(text)) return true;
  // One sheet (Policy Studies 2028) lost its title but keeps the form fields
  // and rules block that no template or checklist page has.
  const all = page.words.map(w => w.t).join(' ');
  return /Residency Req/.test(all) && /Class Year:/.test(all);
}

/** The pages that are tracking sheets; departments with their own design put it first. */
function sheetPages(pages: readonly PageContent[]): number[] {
  const titled = pages.flatMap((p, i) => (isTrackingSheet(p) ? [i] : []));
  if (titled.length) return titled;
  return pages[0]?.widgets.length >= FEWEST_BOXES ? [0] : [];
}

export interface ReadEntry {
  entry: TrackingSheetIndexEntry;
  sheet: Omit<TrackingSheet, 'pdf'> | null;
}

/** An index entry for a sheet the app can't show, and why. */
export function problemEntry(
  { program, classYear, url }: SheetLink,
  problem: string,
): TrackingSheetIndexEntry {
  return {
    id: slugify(`${program} ${classYear}`),
    program,
    concentration: null,
    classYear,
    url,
    page: 1,
    problem,
  };
}

/** Every tracking sheet of one PDF; its concentrations are separate pages. */
export function readDocument(
  pages: readonly PageContent[],
  link: SheetLink,
  departments: DepartmentNames,
): ReadEntry[] {
  const { program, classYear, url } = link;
  const taken = new Set<string>();
  const entries = sheetPages(pages).map((i): ReadEntry => {
    const { title, sheet } = readSheet(pages[i], departments);
    const concentration = concentrationOf(title);
    const base = slugify(
      [program, concentration, classYear].filter(Boolean).join(' '),
    );
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    const entry: TrackingSheetIndexEntry = {
      id,
      program,
      concentration,
      classYear,
      url,
      page: i + 1,
    };
    const problem = !titleMatchesProgram(program, title)
      ? `index links a sheet titled "${title}"`
      : sheet.boxes.length < FEWEST_BOXES
        ? `only ${sheet.boxes.length} course boxes found`
        : null;
    return problem
      ? { entry: { ...entry, problem }, sheet: null }
      : { entry, sheet: { id, ...sheet } };
  });
  return entries.length
    ? entries
    : [{ entry: problemEntry(link, 'no tracking sheet page'), sheet: null }];
}
