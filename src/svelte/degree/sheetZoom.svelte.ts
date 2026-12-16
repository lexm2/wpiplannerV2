/**
 * How large the tracking sheet is drawn, in CSS pixels to the PDF point. The
 * sheet fits its pane until the student zooms, so a resized window or panel
 * keeps fitting.
 */
const STEP = 1.25;
const SMALLEST = 0.5;
const LARGEST = 5;
/** Wide screens stop here: past it the rows are only further apart. */
const LARGEST_FIT = 2;
/** Below this the print is too small to read. */
const SMALLEST_FIT = 0.95;
/** A little over half a page: one of the sheet's two columns. */
const COLUMN = 0.54;
/** A point is 1/72 inch and a CSS pixel 1/96, so this is life size. */
const LIFE_SIZE = 96 / 72;

class SheetZoom {
  /** The room the pane has for the page, in px; 0 while it is hidden. */
  room = $state(0);
  pageWidth = $state(612);

  private chosen = $state<number | null>(null);

  private fitted = $derived.by(() => {
    const whole = this.room / this.pageWidth;
    // A phone shows one column at a time and scrolls sideways to the other.
    return whole < SMALLEST_FIT
      ? Math.min(SMALLEST_FIT * 1.5, whole / COLUMN)
      : Math.min(whole, LARGEST_FIT);
  });

  scale = $derived(this.chosen ?? this.fitted);
  percent = $derived(Math.round((this.scale / LIFE_SIZE) * 100));
  fits = $derived(this.chosen === null);
  canZoomIn = $derived(this.scale < LARGEST);
  canZoomOut = $derived(this.scale > SMALLEST);

  in(): void {
    this.chosen = Math.min(LARGEST, this.scale * STEP);
  }

  out(): void {
    this.chosen = Math.max(SMALLEST, this.scale / STEP);
  }

  fit(): void {
    this.chosen = null;
  }
}

export const sheetZoom = new SheetZoom();
