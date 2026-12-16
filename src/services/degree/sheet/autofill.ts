/**
 * The boxes the Autofill button puts scheduled courses in. A scheduled course
 * comes with no word from Workday on what it counts for, so it is placed only
 * where the sheet itself leaves no doubt. Anything else waits on the list: a
 * course left out costs one drag, and one in the wrong box goes unnoticed.
 *
 * Transcript courses are fillSheet's. One still on the list is there because
 * Workday gave no reason to place it, or because the student took it off.
 */
import type { SheetBox, TrackingSheet } from '../../../types/trackingSheet';
import { candidateCodes } from '../catalogLookup';
import { matchEntries, type SheetFill } from './fillSheet';
import { compareSlotFit, fitTier, hasRule, slotFit } from './sheetAccepts';
import type { SheetEntry } from './sheetEntries';
import { hasWriting, writtenKey } from './writing';

/** One row holds a 1/3 unit course. */
const ROW_CREDITS = 3;

/**
 * The part of the sheet a box is in. Keys start with the section's title, and
 * the kind tells the Humanities major's section from WPI's own of that name.
 */
const sectionOf = (box: SheetBox): string =>
  `${box.kind} ${box.key.split('/')[0]}`;

/** Rows for anything, or for projects, which are never a certain home. */
const isOpenEnded = ({ kind }: SheetBox): boolean =>
  kind === 'free_electives' || kind === 'iqp' || kind === 'mqp';

const numbersOf = (entry: SheetEntry): string[] =>
  entry.codes.flatMap(candidateCodes).map(c => c.number);

const printsNumberOf = (box: SheetBox, entry: SheetEntry): boolean =>
  numbersOf(entry).some(n => new RegExp(`\\b${n}\\b`).test(box.label));

/** Whether the row names the course itself, rather than through a note. */
const printsCourse = (box: SheetBox, entry: SheetEntry): boolean =>
  box.rule === 'row' &&
  fitTier(entry.codes, box.accepts) === 'course' &&
  printsNumberOf(box, entry);

/** Whether another course on the page already uses up a "only one of" rule. */
function isSpent(
  box: SheetBox,
  entry: SheetEntry,
  everyCourse: readonly SheetEntry[],
): boolean {
  return (box.accepts?.onlyOneOf ?? []).some(
    group =>
      entry.codes.some(c => group.includes(c)) &&
      everyCourse.some(
        e => e.key !== entry.key && e.codes.some(c => group.includes(c)),
      ),
  );
}

/** Whether the course surely counts in a row that takes a whole department. */
function fitsDepartmentRow(
  box: SheetBox,
  entry: SheetEntry,
  everyCourse: readonly SheetEntry[],
): boolean {
  if (box.rule !== 'row' && box.rule !== 'list') return false;
  // The sheets don't say which wellness courses count, and Workday doesn't
  // count them all (WPE 1601, the Insight Program). The 1600s and 1700s are
  // the well-being ones; the rest are sports and fitness.
  if (box.kind === 'wpe') return numbersOf(entry).every(n => !/^1[67]/.test(n));
  // Under its other code a cross-listed class may count for something else:
  // CS 3043 is in Social Science only as SS 3043.
  if (
    box.rule === 'list' &&
    entry.codes.some(c => fitTier([c], box.accepts) === null)
  )
    return false;
  if (entry.credits !== ROW_CREDITS) return false;
  // Graduate and special-topic numbers follow rules of their own.
  const numbers = numbersOf(entry);
  if (!numbers.every(n => /^[1-4]\d{3}$/.test(n))) return false;
  // "Any CS - 1101/1102 recommended": a note there bars the other
  // introductory courses, so a 1000-level course has to be one it prints.
  const anyLevel = box.rule === 'row' && box.accepts?.minLevel === undefined;
  if (
    anyLevel &&
    numbers.some(n => n.startsWith('1')) &&
    !printsNumberOf(box, entry)
  )
    return false;
  return !isSpent(box, entry, everyCourse);
}

/** Every box, filled ones included, that is certainly right for the course. */
function certainBoxes(
  sheet: TrackingSheet,
  entry: SheetEntry,
  everyCourse: readonly SheetEntry[],
): SheetBox[] {
  const boxes = sheet.boxes.filter(b => !isOpenEnded(b));
  const sections = (of: SheetBox[]) => new Set(of.map(sectionOf));

  const printed = boxes.filter(b => printsCourse(b, entry));
  if (sections(printed).size > 1) return [];

  const fitting = boxes.filter(b => fitTier(entry.codes, b.accepts) !== null);
  const onlyWellness =
    fitting.length > 0 && fitting.every(b => b.kind === 'wpe');
  const unknown = boxes.some(b => !b.rule || !hasRule(b.accepts));
  if (sections(fitting).size !== 1 || (unknown && !onlyWellness))
    return printed;

  return fitting.filter(b =>
    fitTier(entry.codes, b.accepts) === 'course'
      ? b.rule === 'area' || b.rule === 'list' || printsCourse(b, entry)
      : fitsDepartmentRow(b, entry, everyCourse),
  );
}

/**
 * The courses that want the same boxes as one left without: which of them
 * should go without is the student's choice, so none of them is certain.
 */
function contested(
  candidates: ReadonlyMap<SheetEntry, string[]>,
  owner: ReadonlyMap<string, SheetEntry>,
): Set<SheetEntry> {
  const seated = new Set(owner.values());
  const out = new Set([...candidates.keys()].filter(e => !seated.has(e)));
  // A Set hands over what is added to it while it is being walked.
  for (const entry of out)
    for (const key of candidates.get(entry) ?? []) {
      const holder = owner.get(key);
      if (holder) out.add(holder);
    }
  return out;
}

const compact = (text: string): string =>
  text.replace(/[\s-]+/g, '').toUpperCase();

/** Entry key -> box key, for the scheduled courses with a certain home. */
export function autofill(
  sheet: TrackingSheet,
  fill: SheetFill,
  written: Record<string, string>,
): Record<string, string> {
  const everyCourse = [...Object.values(fill.placed), ...fill.list];
  const typed = sheet.boxes.map(b =>
    compact(written[writtenKey(b.key, 'course')] ?? ''),
  );
  const order = new Map(sheet.boxes.map((b, i) => [b.key, i]));

  const candidates = new Map<SheetEntry, string[]>();
  for (const entry of fill.list) {
    if (entry.source !== 'schedule') continue;
    // The student already wrote it in by hand.
    if (entry.codes.some(c => typed.some(t => t.includes(compact(c)))))
      continue;
    const open = certainBoxes(sheet, entry, everyCourse)
      .filter(b => !fill.placed[b.key] && !hasWriting(b, written))
      .map(b => ({
        key: b.key,
        fit: slotFit(fitTier(entry.codes, b.accepts), b.accepts),
      }))
      .sort(
        (a, b) =>
          compareSlotFit(a.fit, b.fit) || order.get(a.key)! - order.get(b.key)!,
      )
      .map(b => b.key);
    if (open.length) candidates.set(entry, open);
  }

  const owner = matchEntries(
    [...candidates.keys()].sort(
      (a, b) => candidates.get(a)!.length - candidates.get(b)!.length,
    ),
    candidates,
  );
  const unsure = contested(candidates, owner);
  return Object.fromEntries(
    [...owner]
      .filter(([, entry]) => !unsure.has(entry))
      .map(([box, entry]) => [entry.key, box]),
  );
}
