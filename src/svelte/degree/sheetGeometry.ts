import type { Rect, SheetBox } from '../../types/trackingSheet';
import { fitText } from '../../services/degree/sheet/writing';

/**
 * Everything on the sheet is placed in PDF points times --pt, the size of a
 * point on screen, so zooming changes one property and no markup.
 */
const pt = (n: number): string => `calc(var(--pt) * ${n})`;

/** Inline styles that put an element over part of the page. */
export const place = ([left, top, width, height]: Rect): string =>
  `left:${pt(left)};top:${pt(top)};width:${pt(width)};height:${pt(height)}`;

/** The type size the downloaded PDF would use for the same text. */
export const textSize = (text: string, rect: Rect): string =>
  `font-size:${pt(Math.round(fitText(text, rect) * 100) / 100)}`;

/** The rectangle around every part of a box. */
export function outlineOf(box: SheetBox): Rect {
  const rects = Object.values(box.parts);
  const left = Math.min(...rects.map(r => r[0]));
  const top = Math.min(...rects.map(r => r[1]));
  const right = Math.max(...rects.map(r => r[0] + r[2]));
  const bottom = Math.max(...rects.map(r => r[1] + r[3]));
  return [left, top, right - left, bottom - top];
}
