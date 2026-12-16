import { tick } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { reduceMotion } from './transitions';

/**
 * Course-list term-expansion FLIP animation, kept out of CourseList.svelte so
 * the component stays render-only.
 *
 * The FLIP needs a pre-swap height measurement, so it can't be a declarative
 * Svelte transition; all motion here runs on WAAPI element.animate().
 *
 * `expandedTerm` (courseId -> 'A'|'B'|'C'|'D') is the reactive source the list
 * template reads; `toggleTerm` mutates it (running the collapse fade first), and
 * the `termFlip` action animates the `.course-item` height when it changes.
 * CourseList is the only consumer, so a module-level singleton store is fine.
 */

// courseId -> expanded term letter ('A'|'B'|'C'|'D').
export const expandedTerm = new SvelteMap<string, string>();

// courseId -> .course-item height captured at click time, before the DOM swaps.
// The FLIP needs the *pre-swap* height; an action's update() runs post-swap.
const pendingStartHeight = new Map<string, number>();

// A different term can take over while the previous panel fades out.
const collapsingPanels = new WeakSet<HTMLElement>();

// Bound the stagger so large courses stay responsive.
const badgeDelay = (step: number) => Math.min(step * 25, 120);

// ~2ms per pixel of height delta, clamped to [200, 500]ms, so longer
// expansions take a bit longer.
function heightAnimDuration(from: number, to: number): number {
  return Math.min(500, Math.max(200, Math.abs(to - from) * 2));
}

// Group badges into their wrapped visual rows by offsetTop (flex-wrap lays them
// out in rows); within a row they keep DOM order. Used for the diagonal cascade.
function groupBadgeRows(badges: HTMLElement[]): HTMLElement[][] {
  const rowMap = new Map<number, HTMLElement[]>();
  for (const b of badges) {
    const top = b.offsetTop;
    if (!rowMap.has(top)) rowMap.set(top, []);
    rowMap.get(top)!.push(b);
  }
  return Array.from(rowMap.keys())
    .sort((a, b) => a - b)
    .map(k => rowMap.get(k)!);
}

// Lock a row at its current height + clip overflow synchronously, before the
// rune mutation triggers the {#if} swap. This stops the new content from
// painting at full size for one frame (the flash) - it renders clipped inside
// the locked height until termFlip animates the height to its new value.
function lockForFlip(item: HTMLElement, courseId: string): void {
  const h = item.getBoundingClientRect().height;
  item.style.height = `${h}px`;
  item.style.overflow = 'hidden';
  item.style.willChange = 'height';
  pendingStartHeight.set(courseId, h);
}

// The term row stays mounted, so keyboard focus follows the same button.
export function toggleTerm(
  e: MouseEvent,
  courseId: string,
  term: string,
): void {
  const item = (e.currentTarget as HTMLElement | null)?.closest(
    '[data-course-item]',
  ) as HTMLElement | null;
  const container = item?.querySelector(
    '[data-term-sections]',
  ) as HTMLElement | null;
  const collapsing = expandedTerm.get(courseId) === term;
  // Collapsing with motion: play the open animation in reverse - fade the
  // section badges out diagonally from the bottom-right up to the top-left,
  // THEN collapse the row. The {#if} swap removes the badges from the DOM the
  // instant the rune flips, so the fade must run here, before that mutation.
  if (!reduceMotion && collapsing && item && container) {
    if (collapsingPanels.has(container)) return;
    const rows = groupBadgeRows(
      Array.from(container.querySelectorAll('[data-section-badge]')),
    );
    let maxStep = 0;
    rows.forEach((row, ri) =>
      row.forEach((_, ci) => {
        maxStep = Math.max(maxStep, ri + ci);
      }),
    );
    // Start at the visible opacity, even if the user reversed mid-reveal.
    // Hold that value during the stagger and stay hidden until the DOM swap.
    const fades = rows.flatMap((row, ri) =>
      row.map((b, ci) =>
        b.animate([{ opacity: getComputedStyle(b).opacity }, { opacity: 0 }], {
          duration: 100,
          delay: badgeDelay(maxStep - (ri + ci)) / 2,
          easing: 'ease',
          fill: 'both',
        }),
      ),
    );
    // Once the crumbs have faded out, lock the height and flip to collapsed.
    collapsingPanels.add(container);
    void Promise.all(fades.map(a => a.finished))
      .then(() => {
        if (!container.isConnected || expandedTerm.get(courseId) !== term)
          return;
        lockForFlip(item, courseId);
        expandedTerm.delete(courseId);
      })
      .catch(() => {
        /* a fade was cancelled (e.g. row unmounted) - skip */
      })
      .finally(() => collapsingPanels.delete(container));
    return;
  }

  if (!reduceMotion && item) lockForFlip(item, courseId);
  if (collapsing) expandedTerm.delete(courseId);
  else expandedTerm.set(courseId, term);
}

// Driven by the `expandedTerm` rune: when a course's expanded term changes,
// Svelte swaps the {#if expanded} content, then this action animates the
// .course-item height from its old value to its new one (overflow clipped
// during the tween) and fades the section badges ("crumbs") in one-by-one.
// Badges are visible by default so a filtered-out row restored already expanded
// needs no animation to become readable.
export function termFlip(item: HTMLElement, term: string | undefined) {
  let current = term;
  let cancel: (() => void) | null = null;

  function run(startH: number): void {
    cancel?.();

    // The row is already locked at startH with overflow:hidden (set in the
    // click handler, before the swap painted). Measure the new content's full
    // height while it's at auto - also the moment to read each badge's wrapped
    // row position - then WAAPI animates height from startH to the target
    // (inline height is released so layout ends at its natural value).
    item.style.willChange = 'height';
    item.style.overflow = 'hidden';
    item.style.height = 'auto';
    const targetH = item.getBoundingClientRect().height;

    // Group section badges into visual rows. The stagger delay is diagonal -
    // (rowIndex + colIndex) * step - so each row starts one step after the
    // previous instead of waiting for it to finish. A single row is just
    // 0,1,2,…; many rows cascade as a wavefront without taking years.
    const rows = groupBadgeRows(
      Array.from(
        item.querySelectorAll('[data-term-sections] [data-section-badge]'),
      ),
    );

    item.style.height = '';
    const heightAnim = item.animate(
      [{ height: `${startH}px` }, { height: `${targetH}px` }],
      {
        duration: heightAnimDuration(startH, targetH),
        easing: 'ease',
      },
    );

    // Backwards fill hides each badge only during its own entrance delay.
    // Once finished, normal CSS owns opacity again.
    const badgeAnims = rows.flatMap((row, ri) =>
      row.map((badge, ci) =>
        badge.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 150,
          delay: badgeDelay(ri + ci),
          easing: 'ease-out',
          fill: 'backwards',
        }),
      ),
    );

    const finish = (): void => {
      item.style.height = '';
      item.style.overflow = '';
      item.style.willChange = '';
      cancel = null;
    };

    heightAnim.finished.then(finish).catch(() => {});
    cancel = () => {
      heightAnim.cancel();
      for (const a of badgeAnims) a.cancel();
      finish();
    };
  }

  return {
    update(next: string | undefined): void {
      if (reduceMotion || next === current) return;
      current = next;
      // Start height was captured at click (pre-swap); fall back to live height.
      const courseId = item.dataset.courseId;
      const startH =
        (courseId != null ? pendingStartHeight.get(courseId) : undefined) ??
        item.getBoundingClientRect().height;
      if (courseId != null) pendingStartHeight.delete(courseId);
      // Wait for the {#if} swap to land, then animate to the new height.
      void tick().then(() => {
        if (item.isConnected && current === next) run(startH);
      });
    },
    destroy(): void {
      cancel?.();
    },
  };
}
