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
import {
  matchEntries,
  openBoxes,
  rankBoxes,
  type SheetFill,
} from './fillSheet';
import { fitTier, hasRule } from './sheetAccepts';
import type { SheetEntry } from './sheetEntries';
import { writtenKey } from './writing';

/** One row holds a 1/3 unit course. */
const ROW_CREDITS = 3;

/** Rows for anything, or for projects, which are never a certain home. */
const isOpenEnded = ({ kind }: SheetBox): boolean =>
  kind === 'free_electives' || kind === 'iqp' || kind === 'mqp';

const numbersOf = (entry: SheetEntry): string[] =>
  entry.codes.flatMap(candidateCodes).map(c => c.number);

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

/**
 * Whether the sheets leave no doubt about a wellness course. They don't say
 * which ones count, and Workday doesn't count them all (WPE 1601, the Insight
 * Program). The 1600s and 1700s are the well-being ones; the rest are sports
 * and fitness.
 */
const isSport = (entry: SheetEntry): boolean =>
  numbersOf(entry).every(n => !/^1[67]/.test(n));

/** Whether it fills a row; graduate and special-topic numbers have rules of their own. */
const isFullUndergraduate = (entry: SheetEntry): boolean =>
  entry.credits === ROW_CREDITS &&
  numbersOf(entry).every(n => /^[1-4]\d{3}$/.test(n));

/** Whether the row alone settles that the course counts in it. */
function isCertain(
  box: SheetBox,
  entry: SheetEntry,
  everyCourse: readonly SheetEntry[],
): boolean {
  const tier = fitTier(entry.codes, box.accepts);
  if (tier === null || !box.rule || box.rule === 'section') return false;
  if (tier === 'course') return true;
  if (box.kind === 'wpe') return isSport(entry);
  // Under its other code a cross-listed class may count for something else:
  // CS 3043 is in Social Science only as SS 3043.
  if (
    box.rule === 'list' &&
    entry.codes.some(c => fitTier([c], box.accepts) === null)
  )
    return false;
  return isFullUndergraduate(entry) && !isSpent(box, entry, everyCourse);
}

const inOneSection = (boxes: readonly SheetBox[]): boolean =>
  new Set(boxes.map(b => b.section)).size === 1;

/** Every box, filled ones included, that is certainly right for the course. */
function certainBoxes(
  sheet: TrackingSheet,
  entry: SheetEntry,
  everyCourse: readonly SheetEntry[],
): SheetBox[] {
  const boxes = sheet.boxes.filter(b => !isOpenEnded(b));
  const fitting = boxes.filter(b => fitTier(entry.codes, b.accepts) !== null);
  if (inOneSection(fitting)) {
    // A row with no known rule might want the course too, unless it is a
    // wellness course, which nothing else takes.
    const nothingElseTakesIt =
      fitting.every(b => b.kind === 'wpe') ||
      boxes.every(b => b.rule && hasRule(b.accepts));
    if (nothingElseTakesIt)
      return fitting.filter(b => isCertain(b, entry, everyCourse));
  }
  const printed = fitting.filter(
    b => b.rule === 'row' && fitTier(entry.codes, b.accepts) === 'course',
  );
  return inOneSection(printed) ? printed : [];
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
  const open = new Set(openBoxes(sheet, fill.placed, written));

  const candidates = new Map<SheetEntry, string[]>();
  for (const entry of fill.list) {
    if (entry.source !== 'schedule') continue;
    // The student already wrote it in by hand.
    if (entry.codes.some(c => typed.some(t => t.includes(compact(c)))))
      continue;
    const boxes = certainBoxes(sheet, entry, everyCourse).filter(b =>
      open.has(b),
    );
    if (boxes.length) candidates.set(entry, rankBoxes(entry, boxes));
  }

  const owner = matchEntries(candidates);
  const unsure = contested(candidates, owner);
  return Object.fromEntries(
    [...owner]
      .filter(([, entry]) => !unsure.has(entry))
      .map(([box, entry]) => [entry.key, box]),
  );
}
