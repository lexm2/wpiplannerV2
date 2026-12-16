/**
 * Svelte action giving a popup menu the keyboard model of a menu button:
 * Arrow Up/Down, Home and End move between its items, and the menu closes when
 * focus leaves it for somewhere other than its trigger (Tab walking on).
 *
 * Escape and clicks outside are the owner's, since they differ per menu (a
 * modal's own Escape handler has to be beaten to it).
 */

const ITEMS = '[role="menuitem"], [role="menuitemradio"]';

export interface MenuKeysParams {
  /** The button that opens the menu; focus moving back to it is not leaving. */
  trigger: Element | null;
  onClose: () => void;
}

/** The menu's enabled, visible items. */
function itemsOf(menu: HTMLElement): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>(ITEMS)].filter(
    el =>
      !(el as HTMLButtonElement).disabled &&
      (el.offsetWidth > 0 || el.offsetHeight > 0),
  );
}

/** Moves focus to a menu's first or last item, as opening it by keyboard does. */
export function focusMenuItem(
  menu: HTMLElement | null | undefined,
  which: 'first' | 'last' = 'first',
): void {
  if (!menu) return;
  const items = itemsOf(menu);
  (which === 'first' ? items[0] : items.at(-1))?.focus();
}

/**
 * Whether a trigger's key press should open its menu with focus inside, like
 * the arrow keys on a native menu button. Enter and Space click the button
 * themselves; the caller tells those apart with `event.detail === 0`.
 */
export function openingKey(e: KeyboardEvent): 'first' | 'last' | null {
  if (e.key === 'ArrowDown') return 'first';
  if (e.key === 'ArrowUp') return 'last';
  return null;
}

/**
 * Where a list's navigation key moves focus from item `at` (-1 when none has
 * it) of `length`, wrapping at both ends. Null for any other key.
 */
export function steppedIndex(
  key: string,
  at: number,
  length: number,
): number | null {
  if (length === 0) return null;
  if (key === 'ArrowDown') return (at + 1) % length;
  if (key === 'ArrowUp') return at <= 0 ? length - 1 : at - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  return null;
}

export function menuKeys(node: HTMLElement, params: MenuKeysParams) {
  let current = params;

  function onKeydown(e: KeyboardEvent): void {
    const items = itemsOf(node);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = steppedIndex(e.key, at, items.length);
    if (next === null) return;
    e.preventDefault();
    items[next].focus();
  }

  function onFocusout(e: FocusEvent): void {
    // No destination (window blur, a click on dead space) is not a Tab away;
    // clicks outside are the owner's clickOutside.
    const to = e.relatedTarget as Node | null;
    if (!to || node.contains(to) || current.trigger?.contains(to)) return;
    current.onClose();
  }

  node.addEventListener('keydown', onKeydown);
  node.addEventListener('focusout', onFocusout);

  return {
    update(next: MenuKeysParams): void {
      current = next;
    },
    destroy(): void {
      node.removeEventListener('keydown', onKeydown);
      node.removeEventListener('focusout', onFocusout);
    },
  };
}
