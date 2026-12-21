import {
  PDFWorker,
  RenderingCancelledException,
  getDocument,
} from 'pdfjs-dist/legacy/build/pdf.mjs';

/**
 * Draws a tracking sheet's one page with pdf.js. Imported only once a sheet is
 * on screen, since pdf.js is large. The legacy build, because the modern one
 * needs browsers from the last few months.
 */

/** Past this many pixels a phone's browser refuses the canvas. */
const MOST_PIXELS = 16_000_000;

export interface PdfPage {
  /**
   * Draw the page `scale` CSS pixels to the point. A later call replaces one
   * still running, which then resolves to null.
   */
  draw(scale: number): Promise<HTMLCanvasElement | null>;
  close(): void;
}

let worker: PDFWorker | null = null;

/**
 * One worker for every sheet, kept for good. Left to itself pdf.js ends the
 * worker with each document, and refuses the next one while that goes on.
 */
const sharedWorker = (): PDFWorker => {
  if (worker) return worker;
  const port = new Worker(
    new URL('../../workers/pdf.worker.ts', import.meta.url),
    { type: 'module' },
  );
  // pdf.js's own types say a port can only be null.
  worker = new PDFWorker({ port: port as unknown as null });
  return worker;
};

export async function openPdfPage(pdf: Uint8Array): Promise<PdfPage> {
  const task = getDocument({ data: pdf, worker: sharedWorker() });
  const page = await (await task.promise).getPage(1);
  let running: { cancel(): void } | null = null;

  return {
    async draw(scale) {
      running?.cancel();
      const { width, height } = page.getViewport({ scale: 1 });
      const sharp = Math.min(
        scale * (window.devicePixelRatio || 1),
        Math.sqrt(MOST_PIXELS / (width * height)),
      );
      const viewport = page.getViewport({ scale: sharp });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const render = page.render({ canvas, viewport });
      running = render;
      try {
        await render.promise;
        return canvas;
      } catch (error) {
        if (error instanceof RenderingCancelledException) return null;
        throw error;
      }
    },
    close() {
      running?.cancel();
      void task.destroy();
    },
  };
}
