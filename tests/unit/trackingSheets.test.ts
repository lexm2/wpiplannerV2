import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import type {
  SheetSection,
  SheetSlot,
  TrackingSheet,
} from '../../src/types/trackingSheet';
import {
  acceptsFromHint,
  acceptsFromNote,
  acceptsFromSectionText,
  scanCodes,
  withAccepts,
} from '../../scripts/tracking-sheets/accepts';
import {
  parseDocument,
  titleMatchesProgram,
} from '../../scripts/tracking-sheets/sheets';
import type { PageText } from '../../scripts/tracking-sheets/types';

const DEPARTMENTS = new Set(
  `AB ACC AE AR BB BME BUS CE CH CHE CN CS DEV DS ECE ECON EN ENV ES ETR FIN GE GN GOV HI HU ID IMGD INTL ISE MA ME MIS MKT MU OBC OIE PH PSY PY RBE RE SD SOC SP SS STS TH WR`.split(
    ' ',
  ),
);

const NAMES = new Map([...DEPARTMENTS].map(d => [d, d] as [string, string]));
NAMES.set('CS', 'Computer Science');
NAMES.set('PH', 'Physics');

function load(name: string): PageText {
  const raw = JSON.parse(
    readFileSync(
      join(
        import.meta.dirname,
        '..',
        'fixtures',
        'tracking-sheets',
        `${name}.json`,
      ),
      'utf-8',
    ),
  ) as {
    width: number;
    height: number;
    words: Array<[string, number, number, number, number]>;
  };
  return {
    width: raw.width,
    height: raw.height,
    words: raw.words.map(([t, x0, y0, x1, y1]) => ({ t, x0, y0, x1, y1 })),
  };
}

function parse(name: string, program: string, classYear: number) {
  const [entry] = parseDocument([load(name)], {
    program,
    classYear,
    url: 'https://example.test/sheet.pdf',
  });
  return entry;
}

function sheetOf(
  name: string,
  program: string,
  classYear: number,
): TrackingSheet {
  const entry = parse(name, program, classYear);
  if (!entry.sheet) throw new Error(entry.reason);
  return withAccepts(entry.sheet, NAMES);
}

const slotsOf = (s: SheetSection): SheetSlot[] =>
  s.content.filter((c): c is SheetSlot => c.type === 'slot');
const section = (sheet: TrackingSheet, id: string): SheetSection => {
  const found = sheet.sections.find(s => s.id === id);
  if (!found) throw new Error(`no section ${id}`);
  return found;
};
const slot = (sheet: TrackingSheet, n: string): SheetSlot => {
  const found = sheet.sections.flatMap(slotsOf).find(s => s.n === n);
  if (!found) throw new Error(`no slot ${n}`);
  return found;
};

describe('Computer Science 2030', () => {
  const sheet = sheetOf('cs-2030', 'Computer Science', 2030);

  it('reads the title block and general notes', () => {
    expect(sheet.id).toBe('computer-science-2030');
    expect(sheet.title).toBe('COMPUTER SCIENCE MAJOR');
    expect(sheet.effective).toBe(
      'Effective for students entering AY 2026-2027',
    );
    expect(sheet.notes[0]).toEqual({
      n: null,
      text: 'Minimum total academic credit = 15 units',
    });
    expect(sheet.notes.map(n => n.n)).toEqual([null, null, 1, 2, 3, 4, 5]);
    expect(sheet.notes.find(n => n.n === 1)?.text).toContain(
      '\nb. Must include',
    );
  });

  it('counts the slots of each section', () => {
    const counts = Object.fromEntries(
      sheet.sections.map(s => [s.id, slotsOf(s).length]),
    );
    expect(counts).toMatchObject({
      'humanities-and-arts': 6,
      'wellness-and-physical-education': 4,
      'social-science': 2,
      'the-interactive-qualifying-project': 3,
      'free-electives': 3,
      'computer-science': 18,
      mathematics: 7,
    });
  });

  it('continues the left column at the top of the right', () => {
    const cs = section(sheet, 'computer-science');
    expect(cs.column).toBe(0);
    const split = cs.splitAt ?? -1;
    const first = cs.content[split] as SheetSlot;
    expect(first.n).toBe('27');
    expect(
      slotsOf(cs)
        .map(s => s.n)
        .slice(-7),
    ).toEqual(['27', '28', '29', '30', '31', '32', '33']);
    expect(slot(sheet, '31').hint).toBe('MQP');
  });

  it('numbers the single WPE line 7.1 to 7.4', () => {
    const wpe = section(sheet, 'wellness-and-physical-education');
    expect(slotsOf(wpe).map(s => [s.n, s.unitsLabel, s.credits])).toEqual([
      ['7.1', '1/12', 0.75],
      ['7.2', '1/12', 0.75],
      ['7.3', '1/12', 0.75],
      ['7.4', '1/12', 0.75],
    ]);
  });

  it('keeps subheadings between the slots', () => {
    const hua = section(sheet, 'humanities-and-arts');
    const order = hua.content.map(c =>
      c.type === 'slot'
        ? `#${c.n}`
        : c.type === 'heading'
          ? `H:${c.text}`
          : 'text',
    );
    const depth = order.indexOf('H:Depth Component');
    expect(order.slice(depth, depth + 5)).toEqual([
      'H:Depth Component',
      'text',
      '#1',
      '#2',
      '#3',
    ]);
    expect(order).toContain('H:Inquiry Seminar or Practicum');
    expect(units(hua)).toBe('6/3 units');
  });

  it('derives what each slot accepts', () => {
    expect(slot(sheet, '17').accepts).toEqual({
      departments: ['CS'],
      minLevel: 2000,
    });
    expect(slot(sheet, '16').accepts).toEqual({ departments: ['CS'] });
    expect(slot(sheet, '39').accepts).toEqual({
      courses: ['MA 2621', 'MA 2631'],
    });
    expect(slot(sheet, '6').accepts).toEqual({
      courses: ['HU 3900', 'HU 3910'],
    });
    expect(slot(sheet, '22').accepts?.courses).toContain('CS 3013');
    expect(slot(sheet, '25').accepts?.courses).toEqual(
      expect.arrayContaining(['GOV 2314', 'ID 2314', 'CS 3043']),
    );
  });

  it('derives section departments from the sheet text', () => {
    expect(section(sheet, 'social-science').accepts).toEqual({
      courses: ['ID 2050'],
      departments: [
        'DEV',
        'ECON',
        'ENV',
        'GOV',
        'PSY',
        'SD',
        'SOC',
        'SS',
        'STS',
      ],
    });
    expect(section(sheet, 'humanities-and-arts').accepts?.departments).toEqual([
      'AB',
      'AR',
      'CN',
      'EN',
      'GN',
      'HI',
      'HU',
      'INTL',
      'ISE',
      'MU',
      'PY',
      'RE',
      'SP',
      'TH',
      'WR',
    ]);
  });
});

function units(s: SheetSection): string | null {
  return s.units;
}

describe('Business with Business Analytics 2030', () => {
  const entry = parse('bu-business-analytics-2030', 'Business', 2030);
  const sheet = entry.sheet as TrackingSheet;

  it('reads the concentration from the title', () => {
    expect(entry.id).toBe('business-business-analytics-2030');
    expect(entry.concentration).toBe('Business Analytics');
  });

  it('leaves no empty note behind the stray NOTES line', () => {
    expect(sheet.notes.length).toBeGreaterThan(0);
    expect(sheet.notes.every(n => n.text.trim())).toBe(true);
  });

  it('finds the header the prototype missed', () => {
    const ids = sheet.sections.map(s => s.id);
    expect(ids).toContain('bu-major-w-business-analytics-concentration');
  });

  it('attaches units printed on separate lines', () => {
    for (const n of ['32', '33']) {
      expect(slot(sheet, n).unitsLabel).toBe('1/3');
      expect(slot(sheet, n).credits).toBe(3);
    }
  });

  it('keeps term hints out of the hint', () => {
    expect(slot(sheet, '35').termHint).toBe("A '29");
    expect(slot(sheet, '35').hint).toBeNull();
    expect(slot(sheet, '15').termHint).toBe("AY '29");
  });

  it('uses the printed WPE numbers', () => {
    const wpe = sheet.sections.find(s => s.kind === 'wpe');
    expect(slotsOf(wpe as SheetSection).map(s => s.n)).toEqual([
      '7.1',
      '7.2',
      '7.3',
      '7.4',
    ]);
  });

  it('derives codes and exclusions', () => {
    expect(acceptsFromHint('ECON 1110 or 1120 or 2910', DEPARTMENTS)).toEqual({
      courses: ['ECON 1110', 'ECON 1120', 'ECON 2910'],
    });
  });
});

describe('Mechanical Engineering 2029', () => {
  const sheet = sheetOf('me-2029', 'Mechanical Engineering', 2029);

  it('groups sections under their umbrella headers', () => {
    const groups = sheet.sections.filter(s => s.kind === 'group');
    expect(groups.map(g => g.id)).toEqual([
      'mathematics-and-basic-science',
      'engineering-science-and-design',
    ]);
    expect(groups.every(g => g.content.length === 0)).toBe(true);
    expect(
      sheet.sections
        .filter(s => s.group === 'mathematics-and-basic-science')
        .map(s => s.id),
    ).toEqual(['mathematics', 'science', 'student-selected-courses']);
  });

  it('joins a hint that wraps above and below its number', () => {
    expect(slot(sheet, '38').hint).toBe(
      'Programming (ME 2312/ ME 4512/ BME 1004/ CS 1000/ CS 1004/ CS 1005/ CS 1101/ CS 1102)',
    );
    expect(slot(sheet, '37').hint).toBe(
      'ME 3901 or ME 3902 Engineering Experimentation Options',
    );
    expect(slot(sheet, '38').accepts?.courses).toContain('CS 1101');
  });

  it('keeps notes numbered even when slots follow them', () => {
    expect(sheet.notes.filter(n => n.n !== null).map(n => n.n)).toEqual([
      1, 2, 3,
    ]);
    expect(slotsOf(section(sheet, 'electives')).map(s => s.n)).toEqual([
      '42',
      '43',
      '44',
      '45',
    ]);
  });

  it('reads codes with a trailing title', () => {
    expect(slot(sheet, '27').accepts).toEqual({ courses: ['ES 2501'] });
  });
});

describe('Humanities and Arts 2030', () => {
  const sheet = sheetOf('hua-2030', 'Humanities and Arts', 2030);

  it('puts the HUA-major umbrella above its own sections', () => {
    const umbrella = sheet.sections.find(
      s => s.kind === 'group' && s.title === 'HUMANITIES AND ARTS',
    );
    expect(umbrella?.noteRefs).toEqual([1, 2]);
    const children = sheet.sections.filter(s => s.group === umbrella?.id);
    expect(children.map(c => c.title)).toEqual([
      'HUA WITHIN AREA OF CONCENTRATION',
      'HUA OUTSIDE AREA OF CONCENTRATION',
      'ADDITIONAL HUA',
      'MAJOR QUALIFYING PROJECT',
    ]);
  });

  it('does not read footnote numbers as slots', () => {
    const ints = sheet.sections
      .flatMap(slotsOf)
      .filter(s => s.n !== null)
      .map(s => parseInt(s.n ?? '0', 10));
    expect(Math.max(...ints)).toBe(45);
    expect(sheet.notes.map(n => n.n)).toContain(2);
  });

  it('keeps extra unnumbered lines as unnumbered slots', () => {
    const extra = sheet.sections.find(s => s.id === 'additional-electives');
    expect(slotsOf(extra as SheetSection).every(s => s.n === null)).toBe(true);
  });
});

describe('Management Engineering with BME 2030', () => {
  const entry = parse('mge-bme-2030', 'Management Engineering', 2030);

  it('recognises the lower-case w/ header', () => {
    expect(entry.sheet?.sections.map(s => s.title)).toContain(
      'MGE MAJOR w/ BME CONCENTRATION',
    );
    expect(entry.concentration).toBe('Biomedical Engineering');
  });

  it('derives exclusions from a department list', () => {
    const technical = entry.sheet?.sections.find(
      s => s.id === 'technical-courses',
    );
    const accepts = acceptsFromSectionText(
      technical?.content.flatMap(c => (c.type === 'text' ? [c.text] : [])) ??
        [],
      DEPARTMENTS,
    );
    expect(accepts?.exclude).toEqual([
      'CE 3022',
      'CS 3043',
      'ES 1000',
      'RBE 3100',
    ]);
    expect(accepts?.departments).toContain('RBE');
  });
});

describe('BME 2029', () => {
  it('is reported as unparsed, not guessed at', () => {
    const entry = parse('bme-2029', 'Biomedical Engineering', 2029);
    expect(entry.sheet).toBeNull();
    expect(entry.reason).toMatch(/Program Tracking Sheet/);
  });
});

describe('accepts derivation', () => {
  it('reads codes from the shapes sheets use', () => {
    const a = (hint: string) => acceptsFromHint(hint, DEPARTMENTS);
    expect(a('HU 3900/3910')?.courses).toEqual(['HU 3900', 'HU 3910']);
    expect(a('MA 1021 (Calculus I)')).toEqual({ courses: ['MA 1021'] });
    expect(a('Any OBC (OBC 1010 recommended)')).toEqual({
      departments: ['OBC'],
    });
    expect(a('CH 1010 (Chem 1) or 1020 (Chem 2)')?.courses).toEqual([
      'CH 1010',
      'CH 1020',
    ]);
  });

  it('ignores words that are not departments', () => {
    expect(acceptsFromHint('MQP', DEPARTMENTS)).toBeUndefined();
    expect(acceptsFromHint('AY MQP or IQP', DEPARTMENTS)).toBeUndefined();
    expect(
      acceptsFromHint('E.g., ETR 1100; Other ETR', DEPARTMENTS),
    ).toBeUndefined();
  });

  it('gives a cross-listed course both codes', () => {
    expect(scanCodes('GOV/ID 2314', DEPARTMENTS)).toEqual([
      'GOV 2314',
      'ID 2314',
    ]);
  });
});

describe('accepts from notes and titles', () => {
  it('reads an allowed list and exclusions from a note', () => {
    const note =
      'Courses satisfying the science requirement must come from the AE, BB, CE disciplines. At least three courses must come from BB, CH, where at least two are from one. RBE 3100 and BME 1004 do not count towards the 5/3 units.';
    expect(acceptsFromNote(note, DEPARTMENTS)).toEqual({
      departments: ['AE', 'BB', 'CE'],
      exclude: ['BME 1004', 'RBE 3100'],
    });
  });

  it('ignores a note that only mentions codes', () => {
    expect(
      acceptsFromNote(
        'A cross-listed course may be counted toward only one of areas a, b, and c. See CS 3043 and GOV 2314.',
        DEPARTMENTS,
      ),
    ).toBeUndefined();
  });

  it('gives CS 2030 science section the departments of Note 4', () => {
    const sheet = sheetOf('cs-2030', 'Computer Science', 2030);
    const science = section(sheet, 'basic-science-and-or-engineering-science');
    expect(science.noteRefs).toEqual([2, 4]);
    expect(science.accepts?.departments).toContain('RBE');
    expect(science.accepts?.exclude).toEqual(['BME 1004', 'RBE 3100']);
  });

  it('takes a department from a title that is exactly its name', () => {
    const sheet = sheetOf('bu-business-analytics-2030', 'Business', 2030);
    expect(section(sheet, 'computer-science').accepts).toEqual({
      departments: ['CS'],
      exclude: ['CS 2022', 'CS 3043'],
    });
    expect(section(sheet, 'basic-science').accepts?.departments).toContain(
      'PH',
    );
  });
});

describe('index mislinks', () => {
  it('accepts wording differences and listed aliases only', () => {
    expect(
      titleMatchesProgram('Computer Science', 'COMPUTER SCIENCE MAJOR'),
    ).toBe(true);
    expect(
      titleMatchesProgram(
        'Aerospace Engineering-Aeronautical',
        'AEROSPACE ENGINEERING MAJOR - Focus on Aeronautical Engineering',
      ),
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

  it('reports a mismatched sheet as unparsed', () => {
    const entry = parse('cs-2030', 'Chemistry', 2030);
    expect(entry.sheet).toBeNull();
    expect(entry.reason).toBe(
      'index links a sheet titled "COMPUTER SCIENCE MAJOR"',
    );
  });
});

describe('Business 2029 breadth list', () => {
  const sheet = sheetOf('bu-business-2029', 'Business', 2029);

  it('keeps a bullet set a hair above its text out of the next slot', () => {
    expect(slot(sheet, '5').hint).toBeNull();
    const hua = sheet.sections.find(s => s.kind === 'hua') as SheetSection;
    expect(
      hua.content.some(
        c =>
          c.type === 'text' && c.text === '- Philosophy and religion (PY, RE)',
      ),
    ).toBe(true);
    expect(hua.accepts?.departments).toEqual(
      expect.arrayContaining(['PY', 'RE']),
    );
  });
});
