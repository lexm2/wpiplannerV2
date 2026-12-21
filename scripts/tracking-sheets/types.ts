/** A word of page text; y grows downward, units are PDF points. */
export interface Word {
  t: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** A fillable box of the PDF's form. Its name is left out: WPI's are unreliable. */
export interface Widget {
  check: boolean;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface PageContent {
  width: number;
  height: number;
  words: Word[];
  widgets: Widget[];
  links: { url: string; x0: number; x1: number; y0: number; y1: number }[];
}
