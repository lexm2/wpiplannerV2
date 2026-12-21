import { describe, it, expect } from 'vitest';
import {
  chooseSheet,
  classYearFromRecord,
  closestSheet,
  sheetIdAfterImport,
} from '../../src/services/degree/sheet/sheetSelection';
import type {
  TrackingSheetIndex,
  TrackingSheetIndexEntry,
} from '../../src/types/trackingSheet';
import { REQ, record, wd } from './sheetFixtures';

function entry(
  program: string,
  classYear: number,
  extra: Partial<TrackingSheetIndexEntry> = {},
): TrackingSheetIndexEntry {
  return {
    id: [program, extra.concentration, classYear].filter(Boolean).join('-'),
    program,
    concentration: null,
    classYear,
    url: `https://example.test/${program}.pdf`,
    page: 1,
    ...extra,
  };
}

const index: TrackingSheetIndex = {
  version: 5,
  sheets: [
    entry('Computer Science', 2028),
    entry('Computer Science', 2029),
    entry('Biology and Biotechnology', 2029),
    entry('Aerospace Engineering-Aeronautical', 2029),
    entry('Aerospace Engineering-Astronautical', 2029),
    entry('Business', 2029, { concentration: 'General Business' }),
    entry('Business', 2029, { concentration: 'Finance' }),
    entry('Business', 2031, { concentration: 'Finance' }),
    entry('Physics', 2029, { problem: 'not a PDF' }),
  ],
};

const majoring = (major: string, period = '2025 Fall A Term') =>
  record([wd('CS 1101', [REQ.cs], { period })], { major });

describe('classYearFromRecord', () => {
  const yearOf = (...periods: string[]) =>
    classYearFromRecord(
      record(periods.map(period => wd('CS 1101', [REQ.cs], { period }))),
    );

  it('is four years after the earliest fall term', () => {
    expect(yearOf('2026 Spring D Term', '2025 Fall B Term')).toBe(2029);
  });

  it('counts a spring start as the previous fall year', () => {
    expect(yearOf('2026 Spring C Term')).toBe(2029);
  });

  it('ignores transfer credit and unreadable periods', () => {
    expect(yearOf('sometime', '2024 Fall A Term')).toBe(2028);
    expect(
      classYearFromRecord(
        record([wd('MA 1021', [REQ.math], { transfer: true })]),
      ),
    ).toBeNull();
  });
});

describe('chooseSheet', () => {
  it('opens the newest Computer Science sheet with nothing to go by', () => {
    expect(chooseSheet(null, null, null)).toEqual({ kind: 'waiting' });
    expect(chooseSheet(null, null, index)).toEqual({
      kind: 'sheet',
      id: 'Computer Science-2029',
    });
  });

  it('opens another sheet when there is no Computer Science one', () => {
    const others = {
      ...index,
      sheets: index.sheets.filter(s => s.program !== 'Computer Science'),
    };
    expect(chooseSheet(null, null, others)).toEqual({
      kind: 'sheet',
      id: 'Biology and Biotechnology-2029',
    });
    expect(chooseSheet(null, null, { ...index, sheets: [] })).toMatchObject({
      kind: 'pick',
      options: [],
    });
  });

  it('keeps showing the sheet last worked on, until a record says otherwise', () => {
    const worked = ['Business-Finance-2029', 'Computer Science-2028', 'gone'];
    expect(chooseSheet(null, null, index, worked)).toEqual({
      kind: 'sheet',
      id: 'Computer Science-2028',
    });
    expect(
      chooseSheet(null, majoring('Computer Science'), index, worked),
    ).toEqual({ kind: 'sheet', id: 'Computer Science-2029' });
  });

  it('honours a chosen sheet, with or without a record or the index', () => {
    const id = 'Computer Science-2028';
    for (const rec of [null, majoring('Computer Science')])
      expect(chooseSheet(id, rec, index)).toEqual({ kind: 'sheet', id });
    expect(chooseSheet(id, null, null)).toEqual({ kind: 'sheet', id });
  });

  it('falls back when the index no longer has the chosen sheet', () => {
    expect(chooseSheet('gone', majoring('Computer Science'), index)).toEqual({
      kind: 'sheet',
      id: 'Computer Science-2029',
    });
    for (const id of ['gone', 'Physics-2029'])
      expect(chooseSheet(id, null, index)).toEqual({
        kind: 'sheet',
        id: 'Computer Science-2029',
      });
  });

  it('matches the record once the index is here', () => {
    const rec = majoring('biology & biotechnology');
    expect(chooseSheet(null, rec, null)).toEqual({ kind: 'waiting' });
    expect(chooseSheet(null, rec, index)).toEqual({
      kind: 'sheet',
      id: 'Biology and Biotechnology-2029',
    });
  });

  it.each([
    [
      'Business',
      '2025 Fall A Term',
      'several',
      ['Business-General Business-2029', 'Business-Finance-2029'],
    ],
    [
      'Aerospace Engineering',
      '2025 Fall A Term',
      'several',
      [
        'Aerospace Engineering-Aeronautical-2029',
        'Aerospace Engineering-Astronautical-2029',
      ],
    ],
    ['Computer', '2025 Fall A Term', 'no_program', []],
    [
      'Computer Science',
      '2020 Fall A Term',
      'no_year',
      ['Computer Science-2028', 'Computer Science-2029'],
    ],
    [
      'Computer Science',
      'sometime',
      'no_class_year',
      ['Computer Science-2028', 'Computer Science-2029'],
    ],
    ['Physics', '2025 Fall A Term', 'no_copy', []],
  ])('asks %s students starting %s: %s', (major, period, why, options) => {
    const choice = chooseSheet(null, majoring(major, period), index);
    expect(choice).toMatchObject({
      kind: 'pick',
      why,
      url: why === 'no_copy' ? 'https://example.test/Physics.pdf' : null,
    });
    if (choice.kind === 'pick')
      expect(choice.options.map(s => s.id)).toEqual(options);
  });
});

describe('sheetIdAfterImport', () => {
  const cs = majoring('Computer Science');
  const finance = 'Business-Finance-2029';
  const cs28 = 'Computer Science-2028';

  it.each([
    ['a first file that settles it', cs28, null, cs, null],
    ['a new major', cs28, majoring('Physics'), cs, null],
    [
      'a new class year',
      cs28,
      majoring('Computer Science', '2024 Fall A Term'),
      cs,
      null,
    ],
    ['the same file again', cs28, cs, cs, cs28],
    [
      'a choice the file leaves open',
      finance,
      null,
      majoring('Business'),
      finance,
    ],
    [
      "another program's sheet, with several to ask about",
      cs28,
      null,
      majoring('Business'),
      null,
    ],
    ['a major with no sheets', cs28, null, majoring('Basket Weaving'), cs28],
  ])('%s', (_name, sheetId, previous, next, expected) => {
    expect(sheetIdAfterImport(sheetId, previous, next, index)).toBe(expected);
  });

  it('keeps the choice without the index', () => {
    expect(sheetIdAfterImport(cs28, null, cs, null)).toBe(cs28);
  });
});

describe('closestSheet', () => {
  const pick = (
    program: string,
    classYear: number | null,
    concentration?: string,
  ) => closestSheet(index.sheets, { program, classYear, concentration })?.id;

  it('keeps the other choices where they still apply', () => {
    expect(pick('Business', 2029, 'Finance')).toBe('Business-Finance-2029');
    expect(pick('Business', 2031, 'General Business')).toBe(
      'Business-General Business-2029',
    );
  });

  it('goes to the nearest class year, or the newest with none asked for', () => {
    expect(pick('Computer Science', 2035)).toBe('Computer Science-2029');
    expect(pick('Computer Science', 2020)).toBe('Computer Science-2028');
    expect(pick('Computer Science', null)).toBe('Computer Science-2029');
  });

  it('has nothing for an unknown program', () => {
    expect(pick('Basket Weaving', 2029)).toBeUndefined();
  });
});
