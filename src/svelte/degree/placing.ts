import { LIST, firstBoxFor } from '../../services/degree/sheet/fillSheet';
import { degreeSheetService } from '../../services/degree/degreeSheetService';
import { degreeState } from './degreeState.svelte';
import { boxElement, courseElement, refocusAfter } from './focusHelpers';

/**
 * Placing a course without dragging it: pick it up, then choose its box. A
 * tap, a click and the keyboard all go through here.
 */

/**
 * Pick a course up, or put it back down if it is the one held. From the
 * keyboard, a course on the list hands focus to a box, so the next key press
 * is already on the sheet.
 */
export function pickUp(entryKey: string, fromKeyboard: boolean): void {
  if (degreeState.held?.key === entryKey) {
    degreeState.hold(null);
    return;
  }
  degreeState.hold(entryKey);
  const { activeSheet: sheet, fill, held, written } = degreeState;
  if (!fromKeyboard || !sheet || !fill || !held) return;
  if (degreeState.boxOf.has(entryKey)) return;
  const box = firstBoxFor(sheet, fill, written, held);
  if (box) void refocusAfter(() => boxElement(box));
}

/** Put the held course in a box, or back on the list, and keep focus on it. */
export function putDown(to: string): void {
  const held = degreeState.held;
  if (!held) return;
  degreeState.hold(null);
  degreeSheetService.move(held.key, to);
  void refocusAfter(() => courseElement(held.key));
}

/** Let go without moving anything. */
export function cancelHold(): void {
  const held = degreeState.held;
  if (!held) return;
  degreeState.hold(null);
  void refocusAfter(() => courseElement(held.key));
}

/**
 * Take a course off the sheet. `stay` keeps focus in its box, for a student
 * working down the sheet by keyboard; a tap gets the course on the list
 * instead, since focusing the box would open the phone's keyboard.
 */
export function takeOff(entryKey: string, stay: boolean): void {
  const box = degreeState.boxOf.get(entryKey);
  degreeState.hold(null);
  degreeSheetService.move(entryKey, LIST);
  void refocusAfter(() =>
    stay && box ? boxElement(box) : courseElement(entryKey),
  );
}
