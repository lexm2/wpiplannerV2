/**
 * Decides which course sits in which slot of a tracking sheet.
 *
 * Placement is by evidence only. A pin is the student's word and always wins.
 * A transcript course is placed on what Workday says it counts for (its
 * requirement's category) combined with the sheet's own text. A scheduled
 * course carries no such evidence and waits on the rail until it is pinned.
 *
 * Pure and deterministic: the same inputs give the same output.
 */
import type {
  SectionKind,
  SheetSection,
  TrackingSheet,
} from '../../../types/trackingSheet';
import type { RequirementCategory } from '../../../types/degree';
import {
  effectiveAccepts,
  projectSlotKind,
  fitTier,
  hasRule,
  sheetSlots,
  type FitTier,
  type SheetSlotRef,
} from './sheetAccepts';
import type { SheetEntry } from './sheetEntries';

/** Pin value that sends an entry to the rail on purpose. */
export const RAIL = 'rail';

type RailReason =
  /** Scheduled courses never place themselves. */
  | 'schedule'
  /** Workday does not count it toward a requirement. */
  | 'not_counted'
  /** Nothing the sheet offers fits, or every slot that fits is taken. */
  | 'no_slot'
  /** The student put it there. */
  | 'pinned';

interface PlacedEntry {
  entry: SheetEntry;
  by: 'pin' | 'auto';
}

interface RailEntry {
  entry: SheetEntry;
  reason: RailReason;
}

interface SectionProgress {
  filledCredits: number;
  totalCredits: number;
  filledSlots: number;
  totalSlots: number;
}

export interface SheetFill {
  /** Slot key -> what sits there. A slot absent from it is empty. */
  placed: Record<string, PlacedEntry>;
  /** Entries without a slot, in entry order. */
  rail: RailEntry[];
  /** Section id -> progress. */
  progress: Record<string, SectionProgress>;
}

/** Section kinds whose slots take the course on Workday's word alone. */
const KIND_FOR_CATEGORY: Partial<Record<RequirementCategory, SectionKind>> = {
  hua: 'hua',
  social_science: 'social_science',
  physical_education: 'wpe',
  iqp: 'iqp',
  mqp: 'mqp',
  free_electives: 'free_electives',
};

const TIER_RANK: Record<FitTier | 'open', number> = {
  course: 0,
  level: 1,
  department: 2,
  open: 3,
};

/**
 * Where the entry could go on Workday's evidence, best fit first, or null if
 * the evidence is only umbrella totals (or absent).
 */
function candidateSlots(
  entry: SheetEntry,
  slots: readonly SheetSlotRef[],
  taken: ReadonlySet<string>,
): SheetSlotRef[] | null {
  const kinds = new Set<SectionKind>();
  let major = false;
  let mqp = false;
  let iqp = false;
  for (const category of entry.categories) {
    if (category === 'major_specific') major = true;
    if (category === 'mqp') mqp = true;
    if (category === 'iqp') iqp = true;
    const kind = KIND_FOR_CATEGORY[category];
    if (kind) kinds.add(kind);
  }
  if (!kinds.size && !major) return null;

  const ranked: {
    ref: SheetSlotRef;
    rank: number;
    level: number;
    order: number;
  }[] = [];
  slots.forEach((ref, order) => {
    if (taken.has(ref.key)) return;
    const accepts = effectiveAccepts(ref.section, ref.slot);
    const ruled = hasRule(accepts);
    const tier = fitTier(entry.codes, accepts);

    const project = projectSlotKind(ref.slot);
    let eligible: boolean;
    if (project) {
      // A project slot takes its own project's courses by category alone,
      // whatever section it is printed in.
      eligible = project === 'mqp' ? mqp : iqp;
    } else if (kinds.has(ref.section.kind)) {
      // Workday's category is the evidence for a gen-ed kind, so a slot with
      // no rule takes it; a slot with one still has to fit.
      eligible = !ruled || tier !== null;
    } else {
      // A major slot with no rule could be anything, so it is filled by hand.
      eligible = major && ref.section.kind === 'major' && tier !== null;
    }
    if (!eligible) return;
    ranked.push({
      ref,
      rank: TIER_RANK[tier ?? 'open'],
      // A 4000-level course fits "CS 2000 or higher" too, but only the
      // 4000-level slot needs it; filling the general one first would leave
      // the sheet asking for an advanced course Workday says is done.
      level: tier === 'level' ? (accepts?.minLevel ?? 0) : 0,
      order,
    });
  });
  ranked.sort(
    (a, b) => a.rank - b.rank || b.level - a.level || a.order - b.order,
  );
  return ranked.map(r => r.ref);
}

/**
 * Maximum matching of entries to slots (Kuhn's augmenting paths). A free slot
 * is taken in preference order before any placed entry is asked to move, so
 * an entry only leaves its best slot when that is the way to seat another.
 */
function matchEntries(
  order: readonly number[],
  candidates: ReadonlyMap<number, SheetSlotRef[]>,
): Map<string, number> {
  const owner = new Map<string, number>();

  const augment = (entry: number, visited: Set<string>): boolean => {
    const options = candidates.get(entry) ?? [];
    for (const { key } of options) {
      if (visited.has(key) || owner.has(key)) continue;
      visited.add(key);
      owner.set(key, entry);
      return true;
    }
    for (const { key } of options) {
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

function progressFor(
  sections: readonly SheetSection[],
  placed: Record<string, PlacedEntry>,
  slots: readonly SheetSlotRef[],
): Record<string, SectionProgress> {
  const out: Record<string, SectionProgress> = {};
  for (const section of sections) {
    out[section.id] = {
      filledCredits: 0,
      totalCredits: 0,
      filledSlots: 0,
      totalSlots: 0,
    };
  }
  for (const { key, section, slot } of slots) {
    const p = out[section.id];
    p.totalSlots += 1;
    p.totalCredits += slot.credits;
    const hit = placed[key];
    if (hit) {
      p.filledSlots += 1;
      p.filledCredits += hit.entry.credits;
    }
  }
  for (const p of Object.values(out)) {
    p.totalCredits = Math.round(p.totalCredits * 100) / 100;
    p.filledCredits = Math.round(p.filledCredits * 100) / 100;
  }
  return out;
}

/**
 * @param pins entry key -> slot key, or {@link RAIL}. A pin naming a slot or
 *   entry that does not exist is ignored, and when two pins name one slot the
 *   entry that comes first in `entries` keeps it; the other is handled as if
 *   unpinned.
 */
export function fillSheet(
  sheet: TrackingSheet,
  entries: SheetEntry[],
  pins: Record<string, string>,
): SheetFill {
  const slots = sheetSlots(sheet);
  const slotKeys = new Set(slots.map(s => s.key));

  const placed: Record<string, PlacedEntry> = {};
  const railed = new Map<string, RailReason>();
  const unplaced: number[] = [];

  entries.forEach((entry, i) => {
    const pin = Object.hasOwn(pins, entry.key) ? pins[entry.key] : undefined;
    if (pin === RAIL) {
      railed.set(entry.key, 'pinned');
    } else if (pin !== undefined && slotKeys.has(pin) && !placed[pin]) {
      placed[pin] = { entry, by: 'pin' };
    } else {
      unplaced.push(i);
    }
  });

  const taken = new Set(Object.keys(placed));
  const candidates = new Map<number, SheetSlotRef[]>();
  const matchable: number[] = [];
  for (const i of unplaced) {
    const entry = entries[i];
    if (entry.source === 'schedule') {
      railed.set(entry.key, 'schedule');
      continue;
    }
    const options = candidateSlots(entry, slots, taken);
    if (options === null) {
      railed.set(entry.key, 'not_counted');
      continue;
    }
    candidates.set(i, options);
    matchable.push(i);
  }

  // Most constrained first, so an entry with one way in is not crowded out;
  // transcript order breaks ties.
  const order = [...matchable].sort(
    (a, b) => candidates.get(a)!.length - candidates.get(b)!.length || a - b,
  );
  const owner = matchEntries(order, candidates);
  const seated = new Set<number>();
  for (const [key, i] of owner) {
    placed[key] = { entry: entries[i], by: 'auto' };
    seated.add(i);
  }
  for (const i of matchable) {
    if (!seated.has(i)) railed.set(entries[i].key, 'no_slot');
  }

  const rail: RailEntry[] = [];
  for (const entry of entries) {
    const reason = railed.get(entry.key);
    if (reason) rail.push({ entry, reason });
  }
  return { placed, rail, progress: progressFor(sheet.sections, placed, slots) };
}
