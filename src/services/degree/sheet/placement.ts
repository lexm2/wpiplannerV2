/**
 * What a sheet's placements look like after a course is put somewhere. Pure,
 * so dragging, tapping and the keyboard share one set of rules.
 */
import { LIST, type SheetFill } from './fillSheet';

type Placements = Record<string, string>;

export interface Move {
  /** The course being put somewhere, and the box it sits in now, if any. */
  entryKey: string;
  from: string | null;
  /** The box it is going to, or {@link LIST}. */
  to: string;
}

/**
 * Placements after a move. A filled box swaps: its course takes the mover's
 * old box, or the list if the mover came from there.
 *
 * Everything on the sheet is written down where it stands first, the courses
 * Workday placed included. Without that, taking one course out of a row would
 * let auto-fill move others into it.
 */
export function applyMove(
  placements: Placements,
  fill: SheetFill,
  { entryKey, from, to }: Move,
): Placements {
  if (to === (from ?? LIST)) return placements;
  const next: Placements = { ...placements };
  for (const entry of fill.list)
    if (entry.source === 'schedule') delete next[entry.key];
    else next[entry.key] = LIST;
  for (const [box, entry] of Object.entries(fill.placed)) next[entry.key] = box;

  const occupant = to === LIST ? undefined : fill.placed[to];
  if (occupant) next[occupant.key] = from ?? LIST;
  next[entryKey] = to;
  return next;
}
