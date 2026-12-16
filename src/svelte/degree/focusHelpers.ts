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

/**
 * Arrow-key navigation for a role="menu": Up/Down (wrapping), Home and End move
 * focus between its menu items, and the first item takes focus when the menu
 * opens, as the menu pattern asks.
 */
export function menuKeys(node: HTMLElement) {
  const items = (): HTMLElement[] =>
    [...node.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter(
      el => !(el as HTMLButtonElement).disabled,
    );

  function onKeydown(e: KeyboardEvent): void {
    const list = items();
    if (!list.length) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (e.key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % list.length;
    else if (e.key === 'ArrowUp') next = at <= 0 ? list.length - 1 : at - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = list.length - 1;
    if (next === null) return;
    e.preventDefault();
    list[next].focus();
  }

  node.addEventListener('keydown', onKeydown);
  items()[0]?.focus();
  return {
    destroy() {
      node.removeEventListener('keydown', onKeydown);
    },
  };
}
