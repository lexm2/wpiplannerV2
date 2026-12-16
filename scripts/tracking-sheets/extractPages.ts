import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PageContent, Word } from './types';

// pdfjs reports runs of text, not words. The parser needs word positions to
// tell a hint from the Term column, so runs are split on whitespace and each
// word is placed by its share of the run's width (sheets use proportional
// fonts, but a run is short enough for the error to stay under a few points).
function splitRun(
  str: string,
  x: number,
  width: number,
  y0: number,
  y1: number,
): Word[] {
  const words: Word[] = [];
  const total = str.length || 1;
  for (const match of str.matchAll(/\S+/g)) {
    const start = match.index;
    words.push({
      t: match[0],
      x0: x + (start / total) * width,
      x1: x + ((start + match[0].length) / total) * width,
      y0,
      y1,
    });
  }
  return words;
}

interface Annotation {
  subtype: string;
  fieldType?: string;
  url?: string;
  rect: [number, number, number, number];
}

function boxesOf(
  annotations: Annotation[],
  height: number,
): Pick<PageContent, 'widgets' | 'links'> {
  const round = (n: number): number => Math.round(n * 10) / 10;
  const widgets: PageContent['widgets'] = [];
  const links: PageContent['links'] = [];
  for (const { subtype, fieldType, url, rect } of annotations) {
    const box = {
      x0: round(Math.min(rect[0], rect[2])),
      x1: round(Math.max(rect[0], rect[2])),
      y0: round(height - Math.max(rect[1], rect[3])),
      y1: round(height - Math.min(rect[1], rect[3])),
    };
    if (subtype === 'Widget' && (fieldType === 'Tx' || fieldType === 'Btn'))
      widgets.push({ check: fieldType === 'Btn', ...box });
    else if (subtype === 'Link' && url) links.push({ url, ...box });
  }
  return { widgets, links };
}

interface Run {
  str: string;
  x: number;
  baseline: number;
  width: number;
  height: number;
}

export async function extractPages(pdf: Uint8Array): Promise<PageContent[]> {
  const task = getDocument({
    data: pdf,
    useSystemFonts: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  const pages: PageContent[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const [, , width, height] = page.view;
      const content = await page.getTextContent();
      const runs: Run[] = [];
      for (const item of content.items) {
        if (!('str' in item) || item.str.trim() === '') continue;
        const run: Run = {
          str: item.str,
          x: item.transform[4],
          baseline: item.transform[5],
          width: item.width,
          height: item.height || Math.abs(item.transform[3]),
        };
        const prev = runs.at(-1);
        // A number set with kerning arrives as separate runs ("1" then "3").
        if (
          prev &&
          Math.abs(prev.baseline - run.baseline) < 0.5 &&
          run.x - (prev.x + prev.width) < 0.5 &&
          run.x - (prev.x + prev.width) > -0.5 &&
          !/\s$/.test(prev.str) &&
          !/^\s/.test(run.str)
        ) {
          prev.str += run.str;
          prev.width = run.x + run.width - prev.x;
        } else {
          runs.push(run);
        }
      }
      const words = runs.flatMap(r =>
        splitRun(
          r.str,
          r.x,
          r.width,
          height - r.baseline - r.height,
          height - r.baseline,
        ),
      );
      const { widgets, links } = boxesOf(await page.getAnnotations(), height);
      pages.push({ width, height, words, widgets, links });
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  return pages;
}
