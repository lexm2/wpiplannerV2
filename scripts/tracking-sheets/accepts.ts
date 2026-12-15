import type {
  SheetSection,
  SheetSlot,
  SheetText,
  SlotAccepts,
  TrackingSheet,
} from '../../src/types/trackingSheet';

type Departments = ReadonlySet<string>;

const NUMBER = /^\d{3,4}[A-Z]?$/;
const sorted = (xs: Iterable<string>): string[] => [...new Set(xs)].sort();

/**
 * Course codes written out in text: "MA 2621 or 2631", "GOV/ID 2314",
 * "ME 4320 / ME 4322". A number belongs to the departments named just before
 * it; a new department after a number starts a new group.
 */
export function scanCodes(text: string, departments: Departments): string[] {
  const codes: string[] = [];
  let pending: string[] = [];
  let afterNumber = false;
  for (const token of text.split(/[\s/,;]+/)) {
    const word = token.replace(/^[(]+|[).:]+$/g, '');
    if (departments.has(word)) {
      if (afterNumber) pending = [];
      pending.push(word);
      afterNumber = false;
    } else if (NUMBER.test(word) && pending.length > 0) {
      for (const dept of pending) codes.push(`${dept} ${word}`);
      afterNumber = true;
    } else if (/^(?:or|and)$/i.test(word)) {
      continue;
    } else {
      pending = [];
      afterNumber = false;
    }
  }
  return sorted(codes);
}

const strip = (text: string): string => text.replace(/\([^()]*\)/g, ' ');

function cleaned(accepts: SlotAccepts): SlotAccepts | undefined {
  const out: SlotAccepts = {};
  if (accepts.courses?.length) out.courses = sorted(accepts.courses);
  if (accepts.departments?.length)
    out.departments = sorted(accepts.departments);
  if (accepts.minLevel !== undefined && out.departments) {
    out.minLevel = accepts.minLevel;
  }
  if (accepts.exclude?.length) out.exclude = sorted(accepts.exclude);
  return Object.keys(out).length > 0 ? out : undefined;
}

/** What a slot's own hint text makes explicit. */
export function acceptsFromHint(
  rawHint: string,
  departments: Departments,
): SlotAccepts | undefined {
  // Examples ("e.g., ETR 1100") illustrate; they do not restrict.
  if (/\be\.g\./i.test(rawHint)) return undefined;
  let hint = rawHint.replace(/^recommended:?\s*/i, '');
  hint = hint.replace(/\s*recommended\b.*$/i, '').trim();

  const level = /\b([A-Z]{2,5})\s+(\d{4})\s+(?:level\s+)?or\s+higher/.exec(
    hint,
  );
  if (level && departments.has(level[1])) {
    return { departments: [level[1]], minLevel: Number(level[2]) };
  }
  const any = /^Any\s+([A-Z]{2,5})\b/.exec(hint);
  if (any && departments.has(any[1])) return { departments: [any[1]] };

  let codes = scanCodes(strip(hint), departments);
  if (codes.length === 0) {
    const inside = [...hint.matchAll(/\(([^()]*)\)/g)].map(m => m[1]).join(' ');
    codes = scanCodes(inside, departments);
  }
  return codes.length > 0 ? { courses: codes } : undefined;
}

/** "BB, CH, CE (except 3022), ID 2050" into departments, courses and exclusions. */
function parseDepartmentList(
  list: string,
  departments: Departments,
): SlotAccepts | undefined {
  const exclude: string[] = [];
  const courses: string[] = [];
  const depts: string[] = [];
  const text = list.replace(
    /\b([A-Z]{2,5})\s*\((?:except|excluding)\s+([^)]*)\)/gi,
    (_whole, dept: string, nums: string) => {
      for (const n of nums.match(/\d{3,4}/g) ?? [])
        exclude.push(`${dept} ${n}`);
      return dept;
    },
  );
  let lastDept: string | null = null;
  for (const part of text.split(/,|\band\b|\bor\b/)) {
    const item = part.trim().replace(/[.*]+$/, '');
    if (!item) continue;
    if (/^\d{3,4}$/.test(item) && lastDept) {
      courses.push(`${lastDept} ${item}`);
      continue;
    }
    const glued = /^([A-Z]{2,5})\s?(\d{4})$/.exec(item);
    if (glued && departments.has(glued[1])) {
      courses.push(`${glued[1]} ${glued[2]}`);
    } else if (departments.has(item)) {
      depts.push(item);
    } else {
      const found = scanCodes(item, departments);
      if (found.length === 0) return undefined;
      courses.push(...found);
      lastDept = found.at(-1)?.split(' ')[0] ?? null;
    }
  }
  return cleaned({ departments: depts, courses, exclude });
}

const merge = (
  parts: Array<SlotAccepts | undefined>,
): SlotAccepts | undefined => {
  const out: SlotAccepts = {};
  for (const p of parts) {
    if (!p) continue;
    out.courses = [...(out.courses ?? []), ...(p.courses ?? [])];
    out.departments = [...(out.departments ?? []), ...(p.departments ?? [])];
    out.exclude = [...(out.exclude ?? []), ...(p.exclude ?? [])];
  }
  return cleaned(out);
};

/** What a section's header and text make explicit about the courses it takes. */
export function acceptsFromSectionText(
  texts: string[],
  departments: Departments,
): SlotAccepts | undefined {
  const parts: Array<SlotAccepts | undefined> = [];
  for (const text of texts) {
    for (const m of text.matchAll(
      /(?:prefix|prefixes|from|Choose from)\s*:\s*([^.]*)/g,
    )) {
      parts.push(parseDepartmentList(m[1], departments));
    }
    // A bare list: "ECON, ENV, GOV, PSY, SD, SOC, SS, STS, DEV and ID2050".
    if (
      /^[A-Z0-9, ]+(?: and [A-Z0-9]+)?\.?$/.test(text) &&
      text.includes(',')
    ) {
      parts.push(parseDepartmentList(text, departments));
    }
    // "(AR, TH, MU)": a parenthetical that is only departments.
    for (const m of text.matchAll(/\(([A-Z]{2,5}(?:,\s*[A-Z]{2,5})*)\)/g)) {
      parts.push(parseDepartmentList(m[1], departments));
    }
    for (const m of text.matchAll(/\b(?:excluding|except)\s+([^.;)]*)/gi)) {
      const codes = scanCodes(m[1], departments);
      if (codes.length > 0) parts.push({ exclude: codes });
    }
  }
  return merge(parts);
}

/**
 * "SYSTEMS" or "SOCIAL IMPS" on a slot name an area the notes define as
 * "Systems (CS 3013, CS 4513, ...)". Words are matched by their first three
 * letters since the slot abbreviates them.
 */
export function acceptsFromNamedArea(
  hint: string,
  notes: string,
  departments: Departments,
): SlotAccepts | undefined {
  if (!/^[A-Z&\s]+$/.test(hint)) return undefined;
  const words = hint
    .toLowerCase()
    .replace(/&/g, ' and ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return undefined;
  const pattern = words
    .map(w => (w === 'and' ? 'and' : `${w.slice(0, 3)}\\w*`))
    .join('\\W+');
  const m = new RegExp(`\\b${pattern}[^()]{0,25}\\(([^()]*)\\)`, 'i').exec(
    notes,
  );
  if (!m) return undefined;
  const codes = scanCodes(m[1], departments);
  return codes.length > 0 ? { courses: codes } : undefined;
}

const comparable = (text: string): string =>
  text
    .toUpperCase()
    .replace(/&/g, ' AND ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();

/**
 * Allowed departments and exclusions that a numbered note states outright:
 * "must come from the AE, BB, CE disciplines" or "RBE 3100 does not count".
 * A note that merely mentions codes says nothing about eligibility.
 */
export function acceptsFromNote(
  note: string,
  departments: Departments,
): SlotAccepts | undefined {
  const parts: Array<SlotAccepts | undefined> = [];
  for (const sentence of note.split(/(?<=\.)\s+|\n/)) {
    const from =
      /\bmust come from (?:the )?(.*?)\s*(?:disciplines|departments)\b/i.exec(
        sentence,
      ) ??
      /\bfrom the following (?:disciplines|departments)\s*:\s*([^.]*)/i.exec(
        sentence,
      );
    if (from) {
      const list = parseDepartmentList(
        from[1].replace(/^the\s+/i, ''),
        departments,
      );
      if (list?.departments) parts.push({ departments: list.departments });
    }
    const out = /^(.*?)\bdo(?:es)? not count\b/i.exec(sentence);
    if (out) {
      const codes = scanCodes(out[1], departments);
      if (codes.length > 0) parts.push({ exclude: codes });
    }
  }
  return merge(parts);
}

const isSlot = (c: SheetText | SheetSlot): c is SheetSlot => c.type === 'slot';

/**
 * Fills in `accepts` where the sheet is explicit: slot hints, then section
 * text, then the notes a header refers to, then a title that is exactly a
 * department's name ("COMPUTER SCIENCE").
 */
export function withAccepts(
  sheet: TrackingSheet,
  departmentNames: ReadonlyMap<string, string>,
): TrackingSheet {
  const departments = new Set(departmentNames.keys());
  const byName = new Map<string, string>();
  for (const [abbreviation, name] of departmentNames) {
    // "OTHER" on a sheet means any other course, not the catalog's catch-all.
    if (name === 'Other') continue;
    byName.set(comparable(name), abbreviation);
  }
  const notes = sheet.notes.map(n => n.text).join(' ');
  const sections = sheet.sections.map((section): SheetSection => {
    const texts = section.content
      .filter((c): c is SheetText => c.type === 'text')
      .map(c => c.text);
    const content = section.content.map(c => {
      if (!isSlot(c) || !c.hint) return c;
      const accepts =
        acceptsFromHint(c.hint, departments) ??
        acceptsFromNamedArea(c.hint, notes, departments);
      return accepts ? { ...c, accepts } : c;
    });
    let accepts = acceptsFromSectionText(texts, departments);
    // Exclusions alone ("Excluding CS 2022") don't say what is allowed.
    const allows = (): boolean => !!(accepts?.departments || accepts?.courses);
    if (!allows() && section.noteRefs) {
      accepts = merge([
        accepts,
        ...sheet.notes
          .filter(n => n.n !== null && section.noteRefs?.includes(n.n))
          .map(n => acceptsFromNote(n.text, departments)),
      ]);
    }
    if (
      !allows() &&
      section.kind !== 'group' &&
      section.kind !== 'social_science'
    ) {
      const own = byName.get(comparable(section.title));
      if (own) accepts = merge([accepts, { departments: [own] }]);
    }
    const { accepts: _old, ...rest } = section;
    void _old;
    return accepts ? { ...rest, content, accepts } : { ...rest, content };
  });
  return { ...sheet, sections };
}
