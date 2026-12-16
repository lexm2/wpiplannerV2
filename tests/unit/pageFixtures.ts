/**
 * WPI's own tracking sheets as extractPages reads them: the words, form boxes
 * and links of one page, with each number rounded to a hundredth of a point.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { departmentNames } from '../../scripts/tracking-sheets/accepts';
import {
  readDocument,
  type ReadEntry,
} from '../../scripts/tracking-sheets/sheets';
import type { PageContent } from '../../scripts/tracking-sheets/types';
import type { TrackingSheet } from '../../src/types/trackingSheet';

type Box = [number, number, number, number];
type Named = [string, ...Box];

interface Stored {
  width: number;
  height: number;
  words: Named[];
  /** The first number is 1 for a check box. */
  widgets: [number, ...Box][];
  links: Named[];
}

const CODES =
  'AB ACC AE AR BB BME BUS CE CH CHE CN CS DEV DS ECE ECON EN ENV ES ETR FIN GE GN GOV HI HU ID IMGD INTL ISE MA ME MIS MKT MU OBC OIE PH PSY PY RBE RE SD SOC SP SS STS TH WPE WR';

export const DEPARTMENTS = departmentNames(
  new Map([
    ...CODES.split(' ').map((c): [string, string] => [c, c]),
    ['CS', 'Computer Science'],
    ['PH', 'Physics'],
  ]),
);

const edges = ([x0, y0, x1, y1]: Box) => ({ x0, y0, x1, y1 });

export function loadPage(name: string): PageContent {
  const path = join(
    import.meta.dirname,
    '../fixtures/tracking-sheets',
    `${name}.json`,
  );
  const { width, height, words, widgets, links } = JSON.parse(
    readFileSync(path, 'utf-8'),
  ) as Stored;
  return {
    width,
    height,
    words: words.map(([t, ...box]) => ({ t, ...edges(box) })),
    widgets: widgets.map(([check, ...box]) => ({
      check: check === 1,
      ...edges(box),
    })),
    links: links.map(([url, ...box]) => ({ url, ...edges(box) })),
  };
}

export function readPage(
  name: string,
  program: string,
  classYear: number,
): ReadEntry[] {
  return readDocument(
    [loadPage(name)],
    { program, classYear, url: 'https://example.test/sheet.pdf' },
    DEPARTMENTS,
  );
}

export function sheetOf(
  name: string,
  program: string,
  classYear: number,
): TrackingSheet {
  const [{ sheet }] = readPage(name, program, classYear);
  if (!sheet) throw new Error(`${name} could not be read`);
  return { ...sheet, pdf: 'test' };
}
