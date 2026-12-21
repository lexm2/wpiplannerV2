import { degreeSheetService } from '../../services/degree/degreeSheetService';
import { boxAt } from '../../services/degree/sheet/boxAt';
import { LIST } from '../../services/degree/sheet/fillSheet';
import type { TrackingSheet } from '../../types/trackingSheet';
import { degreeState } from './degreeState.svelte';
import {
  startDragAutoScroll,
  stopDragAutoScroll,
  updateDragPointer,
} from './dragAutoScroll';

/**
 * Pointer dragging for courses, between the list and the sheet's boxes.
 *
 * The course stays where it is, dimmed, and a small label follows the pointer:
 * a box on the sheet is a few millimetres tall, so a tile carried over it would
 * hide what it is being dropped on.
 *
 * A touch across the course strip scrolls it. A touch moving up onto the
 * sheet, or starting on an already placed course, drags. Taps still pick up.
 */
class CourseDragState {
  /** The course being dragged, or null when idle. */
  entryKey = $state.raw<string | null>(null);
  /** The box under the pointer, or LIST, for highlighting it. */
  target = $state.raw<string | null>(null);
  x = $state(0);
  y = $state(0);
  touch = $state(false);
}

export const courseDrag = new CourseDragState();

const THRESHOLD = 4; // px of movement before a press becomes a drag

/** The sheet's box at a point of the window; a near miss counts. */
export function boxAtPoint(
  sheet: TrackingSheet,
  x: number,
  y: number,
): string | null {
  const page = document.querySelector('#degree-page .sheet-page');
  if (!page) return null;
  const rect = page.getBoundingClientRect();
  const perPoint = rect.width / sheet.width;
  return boxAt(sheet, (x - rect.left) / perPoint, (y - rect.top) / perPoint);
}

/** Where a course let go here would end up. */
function targetAt(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y);
  if (el?.closest('.degree-list')) return LIST;
  const sheet = degreeState.activeSheet;
  return sheet && el?.closest('.sheet-pane') ? boxAtPoint(sheet, x, y) : null;
}

/** The click that ends a drag is not a click on whatever is under it. */
function swallowClick(): void {
  const stop = (e: Event): void => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stop, true));
}

export function draggableCourse(node: HTMLElement, entryKey: string) {
  let current = entryKey;
  let startX = 0;
  let startY = 0;
  let pointerId: number | null = null;
  let dragging = false;
  let trackingTouch = false;
  const root = document.documentElement;

  // Touch events stay addressed to the original course even as the finger
  // crosses into another scroller. Leave a sideways swipe to the browser.
  function onTouchStart(e: TouchEvent): void {
    if (e.touches.length !== 1 || courseDrag.entryKey) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    trackingTouch = true;
    node.addEventListener('touchend', onTouchEnd);
    node.addEventListener('touchcancel', end);
    window.addEventListener('touchstart', cancelMultiTouch, { passive: true });
  }

  function cancelMultiTouch(e: TouchEvent): void {
    if (e.touches.length > 1) end();
  }

  function onTouchMove(e: TouchEvent): void {
    if (!trackingTouch) return;
    if (e.touches.length !== 1 || !e.cancelable) return end();
    const { clientX: x, clientY: y } = e.touches[0];
    if (!dragging) {
      const dx = Math.abs(x - startX);
      const dy = Math.abs(y - startY);
      if (Math.max(dx, dy) < 8) return;
      if (node.closest('.degree-list-strip') && dx > dy) return end();
      if (node.closest('.side-panel') && dy > dx) return end();
      courseDrag.touch = true;
    }
    e.preventDefault();
    move(x, y);
  }

  function onTouchEnd(e: TouchEvent): void {
    if (dragging && e.cancelable) e.preventDefault();
    const touch = e.changedTouches[0];
    drop(touch.clientX, touch.clientY);
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    startX = e.clientX;
    startY = e.clientY;
    pointerId = e.pointerId;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', end);
  }

  function begin(): void {
    dragging = true;
    // On the root, so the release still reaches us outside the window.
    try {
      if (pointerId !== null) root.setPointerCapture(pointerId);
    } catch {
      /* the window listeners still cover the normal case */
    }
    root.classList.add('is-course-dragging');
    window.addEventListener('keydown', onKeydown);
    degreeState.hold(null);
    courseDrag.entryKey = current;
    startDragAutoScroll(courseDrag.x, courseDrag.y, retarget);
  }

  function onPointerMove(e: PointerEvent): void {
    if (
      !dragging &&
      Math.hypot(e.clientX - startX, e.clientY - startY) < THRESHOLD
    )
      return;
    e.preventDefault();
    move(e.clientX, e.clientY);
  }

  function move(x: number, y: number): void {
    courseDrag.x = x;
    courseDrag.y = y;
    if (!dragging) begin();
    updateDragPointer(x, y);
    retarget();
  }

  /** Also runs as the pane scrolls under a still pointer. */
  function retarget(): void {
    if (dragging) courseDrag.target = targetAt(courseDrag.x, courseDrag.y);
  }

  function onPointerUp(e: PointerEvent): void {
    drop(e.clientX, e.clientY);
  }

  function drop(x: number, y: number): void {
    const target = dragging ? targetAt(x, y) : null;
    if (dragging) swallowClick();
    end();
    if (target) degreeSheetService.move(current, target);
  }

  /** Escape abandons a drag in flight; the release that follows drops nothing. */
  function onKeydown(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    // The button is still down, and letting go of it would pick the course up.
    window.addEventListener('pointerup', swallowClick, { once: true });
    end();
  }

  function end(): void {
    trackingTouch = false;
    node.removeEventListener('touchend', onTouchEnd);
    node.removeEventListener('touchcancel', end);
    window.removeEventListener('touchstart', cancelMultiTouch);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('keydown', onKeydown);
    const captured = pointerId;
    pointerId = null;
    if (!dragging) return;
    courseDrag.touch = false;
    dragging = false;
    try {
      if (captured !== null) root.releasePointerCapture(captured);
    } catch {
      /* already released */
    }
    root.classList.remove('is-course-dragging');
    stopDragAutoScroll();
    courseDrag.entryKey = null;
    courseDrag.target = null;
  }

  node.addEventListener('touchstart', onTouchStart, { passive: true });
  node.addEventListener('touchmove', onTouchMove, { passive: false });
  node.addEventListener('pointerdown', onPointerDown);

  return {
    update(next: string) {
      current = next;
    },
    destroy() {
      end();
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('pointerdown', onPointerDown);
    },
  };
}
