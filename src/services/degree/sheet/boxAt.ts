import type { Rect, TrackingSheet } from '../../../types/trackingSheet';

/** How far outside a box, in points, a drop still counts as on it. */
const REACH = 9;

function distance([left, top, width, height]: Rect, x: number, y: number) {
  return Math.hypot(
    Math.max(left - x, 0, x - left - width),
    Math.max(top - y, 0, y - top - height),
  );
}

/**
 * The box nearest a point on the page, any part of its row counting. Rows are
 * only a few millimetres tall, so a near miss goes to the closest one.
 */
export function boxAt(
  sheet: TrackingSheet,
  x: number,
  y: number,
): string | null {
  let best: string | null = null;
  let least = REACH;
  for (const box of sheet.boxes) {
    for (const rect of Object.values(box.parts)) {
      const d = distance(rect, x, y);
      if (d < least) {
        least = d;
        best = box.key;
      }
    }
  }
  return best;
}
