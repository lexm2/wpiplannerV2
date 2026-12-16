/** Whether and how well a course fits what a sheet says a box takes. */
import type { SlotAccepts } from '../../../types/trackingSheet';
import type { DegreeBucketFilterCriteria } from '../../../types/filters';
import { candidateCodes } from '../catalogLookup';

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

/**
 * A course number on the four-digit scale sheets print minimums in, or null
 * for one without digits ("ELEC"). Graduate and experimental numbers have
 * three: CS 534 is above every 4000-level course, and CS 210X is a 2000.
 */
function levelOf(number: string): number | null {
  const m = /^\d+/.exec(number);
  return m ? parseInt(m[0].padEnd(4, '0'), 10) : null;
}

/** How a course matched: by name, by department and level, or by department alone. */
type FitTier = 'course' | 'level' | 'department';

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
  /** Courses the rule names besides those of its level. */
  extras: number;
}

/**
 * How well a box suits a course, for choosing among empty boxes: a named
 * fit, then a level fit, then a department fit, then no rule, then a broken
 * rule. Among level fits the higher minimum comes first, because a 4000-level
 * course fits "CS 2000 or higher" too but only the 4000-level slot needs it;
 * filling the general one first would leave the sheet asking for an advanced
 * course Workday says is done. Of two with one minimum, the rule that names
 * extra courses comes last: "Any CS" is the only row for CS 1101, and CS 2102
 * has others. Takes the tier from {@link fitTier} so the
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
      extras: tier === 'level' ? (accepts?.courses?.length ?? 0) : 0,
    };
  }
  return { rank: hasRule(accepts) ? 4 : 3, level: 0, extras: 0 };
}

/** Negative when `a` is the better slot. */
export function compareSlotFit(a: SlotFit, b: SlotFit): number {
  return a.rank - b.rank || b.level - a.level || a.extras - b.extras;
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
