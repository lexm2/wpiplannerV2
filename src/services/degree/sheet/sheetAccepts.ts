/**
 * What a sheet slot takes: stable slot keys, the rule that applies to a slot,
 * and whether a course fits it.
 */
import type {
  SheetSection,
  SheetSlot,
  SlotAccepts,
  TrackingSheet,
} from '../../../types/trackingSheet';
import type { DegreeBucketFilterCriteria } from '../../../types/filters';
import { candidateCodes } from '../catalogLookup';
import type { SheetEntry } from './sheetEntries';

export interface SheetSlotRef {
  key: string;
  section: SheetSection;
  slot: SheetSlot;
}

/**
 * The number printed on the sheet, else a position-based key. Pins are saved
 * under this, so it must not change when the sheet's other slots do.
 */
export function slotKey(
  section: SheetSection,
  slot: SheetSlot,
  indexInContent: number,
): string {
  return slot.n ?? `${section.id}#${indexInContent}`;
}

/** Every slot in reading order. */
export function sheetSlots(sheet: TrackingSheet): SheetSlotRef[] {
  const out: SheetSlotRef[] = [];
  const seen = new Set<string>();
  for (const section of sheet.sections) {
    section.content.forEach((item, i) => {
      if (item.type !== 'slot') return;
      let key = slotKey(section, item, i);
      // A sheet that prints one number twice would make two slots share a pin.
      if (seen.has(key)) key = `${section.id}#${i}`;
      seen.add(key);
      out.push({ key, section, slot: item });
    });
  }
  return out;
}

/**
 * "MQP" or "IQP" when the slot's whole hint says so, optionally after a
 * department ("AE MQP" on the Aerospace sheets). Such a slot holds a project
 * whatever its code, so it ignores the section it sits in: CS prints its MQP
 * slots inside the COMPUTER SCIENCE section.
 */
export function projectSlotKind(slot: SheetSlot): 'mqp' | 'iqp' | null {
  const m = /^(?:[A-Z]{2,4}\s+)?(MQP|IQP)$/.exec(
    slot.hint?.trim().toUpperCase() ?? '',
  );
  return m ? (m[1].toLowerCase() as 'mqp' | 'iqp') : null;
}

/**
 * The slot's own rule, else its section's, else what the kind implies. Only
 * Wellness & PE implies one: its classes all sit in the WPE department.
 */
export function effectiveAccepts(
  section: SheetSection,
  slot: SheetSlot,
): SlotAccepts | undefined {
  if (projectSlotKind(slot)) return slot.accepts;
  return (
    slot.accepts ??
    section.accepts ??
    (section.kind === 'wpe' ? { departments: ['WPE'] } : undefined)
  );
}

/**
 * Whether the rule names anything a course could match. An accepts that only
 * lists exclusions says what does not count, not what does, so it is no rule.
 */
export function hasRule(accepts: SlotAccepts | undefined): boolean {
  return (
    !!accepts && !!(accepts.courses?.length || accepts.departments?.length)
  );
}

const keyOf = (c: { dept: string; number: string }) => `${c.dept} ${c.number}`;

/** The leading digits of a course number, or null for one without ("ELEC"). */
function levelOf(number: string): number | null {
  const m = /^\d+/.exec(number);
  return m ? parseInt(m[0], 10) : null;
}

/** How a course matched: by name, by department and level, or by department alone. */
export type FitTier = 'course' | 'level' | 'department';

/**
 * How the course fits the rule, or null when it does not. An exclusion on any
 * of its codes rules it out, since a cross-listed class is the same class.
 */
export function fitTier(
  codes: readonly string[],
  accepts: SlotAccepts | undefined,
): FitTier | null {
  if (!accepts || !hasRule(accepts)) return null;
  const parsed = codes.flatMap(candidateCodes);
  const excluded = new Set(
    (accepts.exclude ?? []).flatMap(candidateCodes).map(keyOf),
  );
  if (parsed.some(c => excluded.has(keyOf(c)))) return null;

  const named = new Set(
    (accepts.courses ?? []).flatMap(candidateCodes).map(keyOf),
  );
  if (parsed.some(c => named.has(keyOf(c)))) return 'course';

  const depts = new Set((accepts.departments ?? []).map(d => d.toUpperCase()));
  const inDept = parsed.filter(c => depts.has(c.dept));
  if (!inDept.length) return null;
  if (accepts.minLevel === undefined) return 'department';
  const min = accepts.minLevel;
  return inDept.some(c => (levelOf(c.number) ?? -1) >= min) ? 'level' : null;
}

const TIER_RANK: Record<FitTier, number> = {
  course: 0,
  level: 1,
  department: 2,
};

export interface SlotFit {
  rank: number;
  level: number;
}

/**
 * How well a slot suits a course, for choosing among empty slots: a named
 * fit, then a level fit, then a department fit, then no rule, then a broken
 * rule. Among level fits the higher minimum comes first, because a 4000-level
 * course fits "CS 2000 or higher" too but only the 4000-level slot needs it;
 * filling the general one first would leave the sheet asking for an advanced
 * course Workday says is done. Takes the tier from {@link fitTier} so the
 * caller runs it once.
 */
export function slotFit(
  tier: FitTier | null,
  accepts: SlotAccepts | undefined,
): SlotFit {
  if (tier) {
    return {
      rank: TIER_RANK[tier],
      level: tier === 'level' ? (accepts?.minLevel ?? 0) : 0,
    };
  }
  return { rank: hasRule(accepts) ? 4 : 3, level: 0 };
}

/** Negative when `a` is the better slot. */
export function compareSlotFit(a: SlotFit, b: SlotFit): number {
  return a.rank - b.rank || b.level - a.level;
}

/**
 * True if the entry fits the rule. False covers both "does not fit" and "no
 * rule"; callers that must tell them apart ask {@link hasRule} first.
 */
export function entryFits(
  entry: Pick<SheetEntry, 'codes'>,
  accepts: SlotAccepts | undefined,
): boolean {
  return fitTier(entry.codes, accepts) !== null;
}

/**
 * The catalog filter for browsing courses that fit a rule, leaving out what is
 * already taken or scheduled. null when the rule names nothing to browse by
 * (IQP and MQP: WPI's catalog has no such course), so the caller can hide Browse.
 */
export function acceptsToBrowseCriteria(
  accepts: SlotAccepts | undefined,
  coveredCodes: readonly string[],
  label: string,
  slotRef: string,
): DegreeBucketFilterCriteria | null {
  if (!accepts || !hasRule(accepts)) return null;
  const criteria: DegreeBucketFilterCriteria = {
    allowedDepartments: (accepts.departments ?? []).map(d => d.toUpperCase()),
    excludedCourses: [...(accepts.exclude ?? []), ...coveredCodes],
    label,
    slotRef,
  };
  if (accepts.courses?.length) criteria.allowedCourses = [...accepts.courses];
  if (accepts.minLevel !== undefined) criteria.minLevel = accepts.minLevel;
  return criteria;
}
