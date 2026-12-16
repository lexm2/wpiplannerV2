import { normalizeText } from './text';
import type { Word } from './types';

export interface Line {
  y: number;
  x0: number;
  x1: number;
  words: Word[];
  text: string;
}

const LINE_TOLERANCE = 2.5;

export const midY = (b: { y0: number; y1: number }): number =>
  (b.y0 + b.y1) / 2;

export function groupLines(words: readonly Word[]): Line[] {
  const sorted = [...words].sort((a, b) => midY(a) - midY(b) || a.x0 - b.x0);
  const groups: Word[][] = [];
  let anchor = -Infinity;
  for (const w of sorted) {
    if (groups.length > 0 && Math.abs(midY(w) - anchor) <= LINE_TOLERANCE) {
      groups.at(-1)?.push(w);
    } else {
      groups.push([w]);
      anchor = midY(w);
    }
  }
  return groups.map(g => {
    const ws = g.sort((a, b) => a.x0 - b.x0);
    return {
      y: ws.reduce((sum, w) => sum + midY(w), 0) / ws.length,
      x0: ws[0].x0,
      x1: Math.max(...ws.map(w => w.x1)),
      words: ws,
      text: normalizeText(ws.map(w => w.t).join(' ')),
    };
  });
}

/** The x with the least text across it, searched near the page middle. */
export function findGutter(words: readonly Word[], width: number): number {
  let best = width / 2;
  let bestCover = Infinity;
  for (let x = width * 0.4; x <= width * 0.6; x++) {
    const cover = words.filter(w => w.x0 < x && w.x1 > x).length;
    if (
      cover < bestCover ||
      (cover === bestCover &&
        Math.abs(x - width / 2) < Math.abs(best - width / 2))
    ) {
      bestCover = cover;
      best = x;
    }
  }
  return best;
}
