/**
 * Decides which course sits in which box of a tracking sheet.
 *
 * Where the student put a course always wins. Beyond that only a transcript
 * course places itself, on what Workday says it counts for (its requirement's
 * category) together with what the sheet prints. A scheduled course carries no
 * such evidence and waits on the list.
 *
 * Pure and deterministic: the same inputs give the same output.
 */
import type { RequirementCategory } from '../../../types/degree';
import type {
  BoxKind,
  SheetBox,
  TrackingSheet,
} from '../../../types/trackingSheet';
import {
  compareSlotFit,
  fitTier,
  hasRule,
  slotFit,
  type SlotFit,
} from './sheetAccepts';
import type { SheetEntry } from './sheetEntries';
import { hasWriting } from './writing';

/** Where a course the student took off the sheet is "placed". */
export const LIST = 'list';

export interface SheetFill {
  /** Box key -> the course in it. */
  placed: Record<string, SheetEntry>;
  /** Courses without a box, in entry order. */
  list: SheetEntry[];
}

/**
 * The sheet requirement each of Workday's categories points to. A gen-ed kind
 * takes the course on Workday's word alone; a major row still needs the course
 * to fit what it prints.
 */
const KIND_FOR_CATEGORY: Partial<Record<RequirementCategory, BoxKind>> = {
  hua: 'hua',
  social_science: 'social_science',
  physical_education: 'wpe',
  iqp: 'iqp',
  mqp: 'mqp',
  free_electives: 'free_electives',
  major_specific: 'major',
};

/** The boxes Workday's evidence allows for a course, best fit first. */
function candidateBoxes(
  entry: SheetEntry,
  boxes: readonly SheetBox[],
): string[] {
  const kinds = new Set(entry.categories.map(c => KIND_FOR_CATEGORY[c]));
  const ranked: { key: string; fit: SlotFit; order: number }[] = [];
  if (!kinds.size) return [];
  boxes.forEach(({ key, kind, accepts, blank }, order) => {
    const tier = fitTier(entry.codes, accepts);
    // A course printed on the sheet by name is that course wherever Workday
    // counts it: BME prints MA 1021 under its own math heading.
    const printed = blank === 'tick' && tier === 'course';
    if (!printed && !kinds.has(kind)) return;
    // A major row that prints no rule could be anything, so it is left to the
    // student; a gen-ed row without one takes Workday's word.
    if (tier === null && (kind === 'major' || hasRule(accepts))) return;
    ranked.push({ key, fit: slotFit(tier, accepts), order });
  });
  ranked.sort((a, b) => compareSlotFit(a.fit, b.fit) || a.order - b.order);
  return ranked.map(r => r.key);
}

/**
 * Maximum matching of entries to boxes (Kuhn's augmenting paths). A free box
 * is taken in preference order before any placed entry is asked to move, so
 * an entry only leaves its best box when that is the way to seat another.
 */
export function matchEntries(
  order: readonly SheetEntry[],
  candidates: ReadonlyMap<SheetEntry, string[]>,
): Map<string, SheetEntry> {
  const owner = new Map<string, SheetEntry>();

  const augment = (entry: SheetEntry, visited: Set<string>): boolean => {
    const options = candidates.get(entry) ?? [];
    for (const key of options) {
      if (visited.has(key) || owner.has(key)) continue;
      visited.add(key);
      owner.set(key, entry);
      return true;
    }
    for (const key of options) {
      if (visited.has(key)) continue;
      visited.add(key);
      const holder = owner.get(key);
      if (holder !== undefined && augment(holder, visited)) {
        owner.set(key, entry);
        return true;
      }
    }
    return false;
  };

  for (const entry of order) augment(entry, new Set());
  return owner;
}

/**
 * The box a course was given while it was only scheduled. Once the student
 * takes it, Workday lists it as a new entry, which should stay where it was.
 */
function boxFromSchedule(
  entry: SheetEntry,
  placements: Record<string, string>,
): string | undefined {
  for (const [key, box] of Object.entries(placements)) {
    const m = /^sc:([^-]+)-([^-]+)-\d+$/.exec(key);
    if (m && box !== LIST && entry.codes.includes(`${m[1]} ${m[2]}`))
      return box;
  }
  return undefined;
}

/**
 * @param placements entry key -> box key, or {@link LIST}. One naming a box
 *   the sheet no longer has is ignored, and when two name one box the entry
 *   that comes first keeps it.
 * @param written what the student typed; a row with writing in it is taken.
 */
export function fillSheet(
  sheet: TrackingSheet,
  entries: readonly SheetEntry[],
  placements: Record<string, string>,
  written: Record<string, string> = {},
): SheetFill {
  const free = new Set(
    sheet.boxes.filter(b => !hasWriting(b, written)).map(b => b.key),
  );
  const placed: Record<string, SheetEntry> = {};
  const waiting: SheetEntry[] = [];

  for (const entry of entries) {
    const own = Object.hasOwn(placements, entry.key)
      ? placements[entry.key]
      : entry.source === 'schedule'
        ? undefined
        : boxFromSchedule(entry, placements);
    if (own === LIST) continue;
    if (own !== undefined && free.delete(own)) placed[own] = entry;
    else if (entry.source !== 'schedule') waiting.push(entry);
  }

  const open = sheet.boxes.filter(b => free.has(b.key));
  const candidates = new Map(waiting.map(e => [e, candidateBoxes(e, open)]));
  // Most constrained first, so an entry with one way in is not crowded out;
  // transcript order breaks ties.
  const order = [...waiting].sort(
    (a, b) => candidates.get(a)!.length - candidates.get(b)!.length,
  );
  for (const [key, entry] of matchEntries(order, candidates))
    placed[key] = entry;

  const seated = new Set(Object.values(placed));
  return { placed, list: entries.filter(e => !seated.has(e)) };
}

/**
 * The empty box to offer a course first: the one that suits it best, or the
 * first of any. Only a starting point for the keyboard; nothing is ruled out.
 */
export function firstBoxFor(
  sheet: TrackingSheet,
  fill: SheetFill,
  written: Record<string, string>,
  entry: SheetEntry,
): string | null {
  const ranked = sheet.boxes
    .filter(b => !fill.placed[b.key] && !hasWriting(b, written))
    .map(b => ({
      key: b.key,
      fit: slotFit(fitTier(entry.codes, b.accepts), b.accepts),
    }))
    .sort((a, b) => compareSlotFit(a.fit, b.fit));
  return ranked[0]?.key ?? sheet.boxes[0]?.key ?? null;
}
