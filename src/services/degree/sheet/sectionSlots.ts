/**
 * Slots grouped by section, and which empty slot of a section a course should
 * take when it is placed by section (the Assign menu and the Move sheet).
 */
import type { TrackingSheet } from '../../../types/trackingSheet';
import {
  compareSlotFit,
  effectiveAccepts,
  fitTier,
  sheetSlots,
  slotFit,
  type SheetSlotRef,
  type SlotFit,
} from './sheetAccepts';
import type { SheetEntry } from './sheetEntries';
import type { SheetFill } from './fillSheet';

export type SheetSlotRefs = Map<string, SheetSlotRef[]>;

/** The sheet's slots by section id, each list in reading order. */
export function slotsBySection(sheet: TrackingSheet): SheetSlotRefs {
  const out: SheetSlotRefs = new Map();
  for (const ref of sheetSlots(sheet)) {
    const list = out.get(ref.section.id);
    if (list) list.push(ref);
    else out.set(ref.section.id, [ref]);
  }
  return out;
}

/**
 * The empty slot a course should take in a section: one it fits, the closest
 * fit first (named, then level with the higher minimum first, then department), else one with no rule to
 * break, else any empty one. Placement is free, so a rule-breaking slot is
 * still a valid last resort. null when the section is full.
 */
export function bestEmptySlot(
  slots: readonly SheetSlotRef[],
  placed: SheetFill['placed'],
  entry: Pick<SheetEntry, 'codes'>,
): SheetSlotRef | null {
  let best: { ref: SheetSlotRef; fit: SlotFit } | null = null;
  for (const ref of slots) {
    if (placed[ref.key]) continue;
    const accepts = effectiveAccepts(ref.section, ref.slot);
    const fit = slotFit(fitTier(entry.codes, accepts), accepts);
    if (!best || compareSlotFit(fit, best.fit) < 0) best = { ref, fit };
  }
  return best?.ref ?? null;
}

/** Whether a section has an empty slot the course fits by a rule. */
export function hasFittingEmptySlot(
  slots: readonly SheetSlotRef[],
  placed: SheetFill['placed'],
  entry: Pick<SheetEntry, 'codes'>,
): boolean {
  return slots.some(
    ref =>
      !placed[ref.key] &&
      fitTier(entry.codes, effectiveAccepts(ref.section, ref.slot)) !== null,
  );
}
