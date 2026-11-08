/**
 * The pin arithmetic behind dragging and the Assign menu: what a sheet's pins
 * look like after one entry is put somewhere. Pure, so the rules the drop and
 * the menu share are written (and tested) once.
 *
 * A pin names where the student wants an entry: a slot key, or {@link RAIL}.
 * An entry with no pin goes where the fill puts it, which for a scheduled
 * course is the rail and for a transcript course is wherever Workday's
 * evidence points.
 */
import { RAIL } from './fillSheet';
import type { SheetEntry } from './sheetEntries';

type Pins = Record<string, string>;
type Mover = Pick<SheetEntry, 'key' | 'source'>;

/** Where an entry is "put away" to: a scheduled course's default is the rail, a transcript course has to be told. */
function sendToRail(pins: Pins, entry: Mover): Pins {
  if (entry.source === 'schedule') return withoutPin(pins, entry.key);
  return { ...pins, [entry.key]: RAIL };
}

/** The pins without the entry's: its default placement applies again. */
export function withoutPin(pins: Pins, key: string): Pins {
  if (!Object.hasOwn(pins, key)) return pins;
  const { [key]: _removed, ...rest } = pins;
  return rest;
}

export interface Move {
  /** The entry being put somewhere. */
  entry: Mover;
  /** The slot it sits in now, or null while it is on the rail. */
  from: string | null;
  /** The slot it is going to, or {@link RAIL}. */
  to: string;
  /** The entry in the target slot, if there is one. */
  occupant?: Mover | null;
}

/**
 * Pins after a move. An empty target pins the entry there. A filled target
 * swaps: the entry takes the slot and the occupant takes the entry's origin
 * slot, or the rail if the entry came from the rail. Moving onto the slot an
 * entry already holds, or from the rail to the rail, changes nothing.
 */
export function applyMove(pins: Pins, move: Move): Pins {
  const { entry, from, to, occupant } = move;
  if (to === RAIL) return from === null ? pins : sendToRail(pins, entry);
  if (to === from) return pins;

  const next: Pins = { ...pins, [entry.key]: to };
  if (occupant && occupant.key !== entry.key) {
    if (from !== null) next[occupant.key] = from;
    else return sendToRail(next, occupant);
  }
  return next;
}
