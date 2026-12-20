import { tick } from 'svelte';

/**
 * Hand keyboard focus on after an action unmounts the control that held it
 * (a placed course leaving the list, one sent back to it): without this
 * focus falls to <body> and the next Tab starts from the top of the page. Waits for the DOM
 * to catch up with the state change, then focuses the first candidate that is
 * still on the page.
 */
export async function refocusAfter(
  ...candidates: Array<() => HTMLElement | null | undefined>
): Promise<void> {
  await tick();
  for (const find of candidates) {
    const el = find();
    if (el?.isConnected) {
      el.focus();
      return;
    }
  }
}

const esc = (value: string): string =>
  typeof CSS !== 'undefined' ? CSS.escape(value) : value;

/** A course on the page, wherever it sits now: a box, or the list. */
export function courseElement(entryKey: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `#degree-page [data-entry-key="${esc(entryKey)}"]`,
  );
}

/** What takes focus in a box: the course in it, its first line, or its tick. */
export function boxElement(boxKey: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `#degree-page [data-box-key="${esc(boxKey)}"]`,
  );
}
