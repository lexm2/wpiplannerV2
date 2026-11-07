/** A word of page text; y grows downward, units are PDF points. */
export interface Word {
  t: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface PageText {
  width: number;
  height: number;
  words: Word[];
}
