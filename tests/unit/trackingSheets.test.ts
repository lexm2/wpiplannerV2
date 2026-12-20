import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  acceptsFromHint,
  acceptsFromNote,
  scanCodes,
} from '../../scripts/tracking-sheets/accepts';
import {
  problemEntry,
  titleMatchesProgram,
} from '../../scripts/tracking-sheets/sheets';
import type { Rect, TrackingSheet } from '../../src/types/trackingSheet';
import { DEPARTMENTS, loadPage, readPage, sheetOf } from './pageFixtures';
import { CS, bmeSheet, csSheet } from './sheetFixtures';

const boxOf = (sheet: TrackingSheet, key: string) => {
  const box = sheet.boxes.find(b => b.key === key);
  if (!box) throw new Error(`no box ${key}`);
  return box;
};

const meSheet = sheetOf(
  'mechanical-engineering-2029',
  'Mechanical Engineering',
  2029,
);
const buSheet = sheetOf('business-business-analytics-2030', 'Business', 2030);

describe('every sheet', () => {
  const sheets = { csSheet, bmeSheet, meSheet, buSheet };

  it.each(Object.entries(sheets))('%s has usable boxes', (_, sheet) => {
    const keys = [...sheet.boxes, ...sheet.fields].map(b => b.key);
    expect(new Set(keys).size).toBe(keys.length);
    const rects: Rect[] = [
      ...sheet.boxes.flatMap(b => Object.values(b.parts)),
      ...sheet.fields.map(f => f.rect),
    ];
    for (const [left, top, width, height] of rects) {
      expect(width).toBeGreaterThan(0);
      expect(height).toBeGreaterThan(0);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(left + width).toBeLessThanOrEqual(sheet.width);
      expect(top + height).toBeLessThanOrEqual(sheet.height);
    }
  });
});

describe('Computer Science 2030', () => {
  it('finds the 48 rows, each with a term and a grade', () => {
    expect(csSheet.boxes).toHaveLength(48);
    for (const { parts } of csSheet.boxes)
      expect(Object.keys(parts)).toEqual(['course', 'term', 'grade']);
  });

  it('finds the boxes that are not for a course', () => {
    expect(csSheet.fields.map(f => f.label)).toEqual([
      'Name',
      'Class Year',
      'Advisor',
      '2nd Major',
    ]);
  });

  it('reads what each row takes', () => {
    expect(boxOf(csSheet, CS.cs2000(1)).accepts).toEqual({
      departments: ['CS'],
      minLevel: 2000,
      // Notes 1a, 1b and 1e.
      exclude: [
        'CS 2119',
        'GOV 2314',
        'GOV 2315',
        'ID 2314',
        'IMGD 2000',
        'RBE 3100',
      ],
      onlyOneOf: [
        ['CS 2301', 'CS 2303'],
        ['CS 2102', 'CS 2103', 'CS 210X'],
      ],
    });
    // Note 1a: at the 1000 level, only the two it names.
    expect(boxOf(csSheet, CS.anyCs).accepts).toMatchObject({
      courses: ['CS 1101', 'CS 1102'],
      departments: ['CS'],
      minLevel: 2000,
    });
    expect(boxOf(csSheet, CS.probability).accepts).toEqual({
      courses: ['MA 2621', 'MA 2631'],
    });
    // Printed as an area; the courses come from Note 1.
    expect(boxOf(csSheet, CS.systems).accepts?.courses).toContain('CS 3013');
  });

  it('keeps the parts of the sheet apart', () => {
    const { section } = boxOf(csSheet, CS.cs2000(1));
    expect(boxOf(csSheet, CS.cs4000(2)).section).toBe(section);
    expect(boxOf(csSheet, CS.probability).section).not.toBe(section);
  });

  it('says how directly each row states its rule', () => {
    const rule = (key: string) => boxOf(csSheet, key).rule;
    expect(rule(CS.cs2000(1))).toBe('row');
    expect(rule(CS.probability)).toBe('row');
    expect(rule(CS.systems)).toBe('area');
    expect(rule(CS.ss(1))).toBe('list');
    // Note 4 also asks for a mix of disciplines.
    expect(rule(CS.science(1))).toBe('section');
    expect(rule(CS.mqp(1))).toBeUndefined();
  });

  it('gives the science rows the departments and exclusions of Note 4', () => {
    const { accepts } = boxOf(csSheet, CS.science(1));
    expect(accepts?.departments).toContain('RBE');
    expect(accepts?.exclude).toEqual(['BME 1004', 'RBE 3100']);
  });

  it('knows an MQP row inside the CS section for a project', () => {
    const mqp = boxOf(csSheet, CS.mqp(1));
    expect(mqp).toMatchObject({ kind: 'mqp', blank: 'paper' });
    expect(mqp.accepts).toBeUndefined();
  });

  it('carries a section over from the left column to the right', () => {
    const four = boxOf(csSheet, CS.cs4000(2));
    expect(four.label).toBe('Row 27, COMPUTER SCIENCE, CS 4000 or higher');
    expect(four.parts.course[0]).toBeGreaterThan(csSheet.width / 2);
  });
});

describe('Biomedical Engineering 2029', () => {
  it('reads a sheet with its own design', () => {
    expect(bmeSheet.boxes).toHaveLength(51);
    expect(boxOf(bmeSheet, 'humanities-requirement/1').kind).toBe('hua');
    expect(boxOf(bmeSheet, 'mqp/1').kind).toBe('mqp');
  });

  it('ticks the courses printed with no box of their own', () => {
    expect(boxOf(bmeSheet, 'ma-1021-or-equiv/1')).toMatchObject({
      blank: 'tick',
      accepts: { courses: ['MA 1021'] },
    });
  });

  it('keeps the links', () => {
    expect(bmeSheet.links.map(l => l.url)).toContain(
      'https://www.wpi.edu/academics/undergraduate/interactive-qualifying-project',
    );
  });
});

describe('where boxes land', () => {
  const sheet = (id: string) =>
    JSON.parse(
      readFileSync(`public/tracking-sheets/${id}.json`, 'utf8'),
    ) as TrackingSheet;

  it.each([
    'policy-studies-2028',
    'policy-studies-2029',
    'policy-studies-2030',
    'society-technology-policy-2026',
    'society-technology-policy-2027',
    'society-technology-policy-2028',
  ])('reads the misspelt humanities heading of %s', id => {
    expect(sheet(id).boxes.filter(b => b.kind === 'hua')).toHaveLength(6);
  });

  it.each([2026, 2027, 2028, 2029, 2030])(
    'keeps printed courses of Biomedical Engineering %i apart',
    year => {
      const ticks = sheet(`biomedical-engineering-${year}`)
        .boxes.filter(b => b.blank === 'tick')
        .map(b => b.parts.course);
      for (const a of ticks)
        for (const b of ticks) {
          const sameLine = Math.abs(a[1] - b[1]) < 4;
          if (a !== b && sameLine && a[0] < b[0])
            expect(a[0] + a[2]).toBeLessThanOrEqual(b[0]);
        }
    },
  );
});

describe('the index', () => {
  it('names a concentration from the title', () => {
    const [{ entry }] = readPage(
      'business-business-analytics-2030',
      'Business',
      2030,
    );
    expect(entry).toMatchObject({
      id: 'business-business-analytics-2030',
      concentration: 'Business Analytics',
    });
    expect(entry.problem).toBeUndefined();
  });

  it('reports a link to some other sheet instead of showing it', () => {
    const [{ entry, sheet }] = readPage(
      'computer-science-2030',
      'Chemistry',
      2030,
    );
    expect(sheet).toBeNull();
    expect(entry.problem).toContain('COMPUTER SCIENCE');
  });

  it('keeps an entry for a file that is not a sheet', () => {
    const link = { program: 'MIS', classYear: 2026, url: 'x.docx' };
    expect(problemEntry(link, 'not a PDF')).toMatchObject({
      id: 'mis-2026',
      problem: 'not a PDF',
    });
  });

  it('accepts wording differences and listed aliases only', () => {
    expect(
      titleMatchesProgram('Computer Science', 'COMPUTER SCIENCE MAJOR'),
    ).toBe(true);
    expect(
      titleMatchesProgram(
        'Management Engineering',
        'MGE MAJOR w/ ME CONCENTRATION',
      ),
    ).toBe(true);
    expect(titleMatchesProgram('Chemical Engineering', 'CHEMISTRY MAJOR')).toBe(
      false,
    );
  });
});

describe('what a row takes, from its text', () => {
  const hint = (text: string) => acceptsFromHint(text, DEPARTMENTS.codes);

  it('reads codes from the shapes sheets use', () => {
    expect(hint('HU 3900/3910')?.courses).toEqual(['HU 3900', 'HU 3910']);
    expect(hint('MA 1021 (Calculus I)')).toEqual({ courses: ['MA 1021'] });
    expect(hint('ECON 1110 or 1120 or 2910')?.courses).toEqual([
      'ECON 1110',
      'ECON 1120',
      'ECON 2910',
    ]);
    expect(hint('Any OBC (OBC 1010 recommended)')).toEqual({
      departments: ['OBC'],
    });
  });

  it('ignores projects and examples', () => {
    expect(hint('MQP')).toBeUndefined();
    expect(hint('E.g., ETR 1100; Other ETR')).toBeUndefined();
  });

  it('gives a cross-listed course both codes', () => {
    expect(scanCodes('GOV/ID 2314', DEPARTMENTS.codes)).toEqual([
      'GOV 2314',
      'ID 2314',
    ]);
  });

  it('reads an allowed list and exclusions from a note, and nothing from a mention', () => {
    expect(
      acceptsFromNote(
        'Courses satisfying the science requirement must come from the AE, BB, CE disciplines. RBE 3100 and BME 1004 do not count towards the 5/3 units.',
        DEPARTMENTS.codes,
      ),
    ).toEqual({
      departments: ['AE', 'BB', 'CE'],
      exclude: ['BME 1004', 'RBE 3100'],
    });
    expect(
      acceptsFromNote(
        'A cross-listed course may be counted toward only one of areas a, b, and c. See CS 3043.',
        DEPARTMENTS.codes,
      ),
    ).toBeUndefined();
  });
});

it('keeps the page size the boxes are measured on', () => {
  const page = loadPage('computer-science-2030');
  expect([csSheet.width, csSheet.height]).toEqual([page.width, page.height]);
});
