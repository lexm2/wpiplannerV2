import { describe, it, expect } from 'vitest';
import {
  classYearFromRecord,
  matchSheets,
  programsForMajor,
  unparsedEntryFor,
} from '../../src/services/degree/sheet/sheetSelection';
import type {
  TrackingSheetIndex,
  TrackingSheetIndexEntry,
} from '../../src/types/trackingSheet';
import index from '../../public/tracking-sheets/index.json';
import { REQ, record, wd } from './sheetFixtures';

const real = index as unknown as TrackingSheetIndex;

function entry(
  program: string,
  classYear: number,
  extra: Partial<TrackingSheetIndexEntry> = {},
): TrackingSheetIndexEntry {
  return {
    id: `${program}-${classYear}`,
    program,
    concentration: null,
    classYear,
    url: '',
    page: 1,
    status: 'ok',
    ...extra,
  };
}

describe('classYearFromRecord', () => {
  it('is four years after the earliest fall term', () => {
    const rec = record([
      wd('CS 1101', [REQ.cs], { period: '2025 Fall B Term' }),
      wd('CS 2102', [REQ.cs], { period: '2026 Spring D Term' }),
    ]);
    expect(classYearFromRecord(rec)).toBe(2029);
  });

  it('counts a spring start as the previous fall year', () => {
    const rec = record([
      wd('CS 1101', [REQ.cs], { period: '2026 Spring C Term' }),
    ]);
    expect(classYearFromRecord(rec)).toBe(2029);
  });

  it('ignores transfer credit and unreadable periods', () => {
    const rec = record([
      wd('MA 1021', [REQ.math], { transfer: true }),
      wd('CS 1101', [REQ.cs], { period: 'sometime' }),
      wd('CS 2102', [REQ.cs], { period: '2024 Fall A Term' }),
    ]);
    expect(classYearFromRecord(rec)).toBe(2028);
  });

  it('is null without a WPI term', () => {
    expect(classYearFromRecord(record([]))).toBeNull();
    expect(
      classYearFromRecord(
        record([wd('MA 1021', [REQ.math], { transfer: true })]),
      ),
    ).toBeNull();
  });
});

describe('matchSheets on the real index', () => {
  it('finds the single sheet for a major and year', () => {
    const m = matchSheets(real, 'Computer Science', 2029);
    expect(m).toMatchObject({
      kind: 'one',
      entry: { id: 'computer-science-2029' },
    });
  });

  it('offers a major its concentrations to choose between', () => {
    const m = matchSheets(real, 'Business', 2029);
    expect(m.kind).toBe('choices');
    if (m.kind === 'choices')
      expect(m.entries.map(e => e.concentration)).toContain('General Business');
  });

  it('offers Aerospace Engineering both of its tracks', () => {
    const m = matchSheets(real, 'Aerospace Engineering', 2029);
    expect(m.kind).toBe('choices');
    if (m.kind === 'choices')
      expect(m.entries.map(e => e.program)).toEqual([
        'Aerospace Engineering-Aeronautical',
        'Aerospace Engineering-Astronautical',
      ]);
  });

  it('says when no sheet exists for the major', () => {
    expect(matchSheets(real, 'Underwater Basket Weaving', 2029)).toEqual({
      kind: 'none',
      reason: 'no_program',
      availableYears: [],
    });
  });
});

describe('matchSheets', () => {
  const idx: TrackingSheetIndex = {
    parserVersion: 1,
    sheets: [
      entry('Computer Science', 2028),
      entry('Computer Science', 2029),
      entry('Biology and Biotechnology', 2029),
      entry('Mathematics-Statistics', 2029),
      entry('Physics', 2029, { status: 'unparsed' }),
      entry('Physics', 2030),
    ],
  };

  it('ignores case, punctuation, dashes and & versus and', () => {
    expect(matchSheets(idx, 'computer  science', 2029).kind).toBe('one');
    expect(matchSheets(idx, 'Biology & Biotechnology', 2029).kind).toBe('one');
    expect(matchSheets(idx, 'Biology, and Biotechnology.', 2029).kind).toBe(
      'one',
    );
    const emDash = String.fromCharCode(0x2014);
    expect(
      matchSheets(idx, `Mathematics ${emDash} Statistics`, 2029).kind,
    ).toBe('one');
    expect(matchSheets(idx, 'Mathematics - Statistics', 2029).kind).toBe('one');
  });

  it('does not match a major that only shares a prefix', () => {
    expect(matchSheets(idx, 'Computer', 2029)).toMatchObject({
      kind: 'none',
      reason: 'no_program',
    });
    expect(matchSheets(idx, '', 2029)).toMatchObject({ kind: 'none' });
  });

  it('says when the program has no sheet for the year, and which years do', () => {
    expect(matchSheets(idx, 'Computer Science', 2031)).toEqual({
      kind: 'none',
      reason: 'no_year',
      availableYears: [2028, 2029],
    });
  });

  it('says when the year exists but could not be parsed', () => {
    expect(matchSheets(idx, 'Physics', 2029)).toEqual({
      kind: 'none',
      reason: 'unparsed',
      availableYears: [2030],
    });
  });

  it('says when the class year is unknown', () => {
    expect(matchSheets(idx, 'Computer Science', null)).toEqual({
      kind: 'none',
      reason: 'no_class_year',
      availableYears: [2028, 2029],
    });
  });
});

describe('programsForMajor and unparsedEntryFor', () => {
  const entry = (
    id: string,
    program: string,
    classYear: number,
    status: 'ok' | 'unparsed',
  ) => ({
    id,
    program,
    concentration: null,
    classYear,
    url: `https://example.test/${id}.pdf`,
    page: 1,
    status,
  });
  const index = {
    parserVersion: 3,
    sheets: [
      entry('cs-2029', 'Computer Science', 2029, 'ok'),
      entry(
        'ae-astro-2029',
        'Aerospace Engineering-Astronautical',
        2029,
        'unparsed',
      ),
      entry('ae-aero-2029', 'Aerospace Engineering-Aeronautical', 2029, 'ok'),
    ],
  };

  it('finds every program a major names, with its variants', () => {
    expect(programsForMajor(index, 'Aerospace Engineering')).toEqual([
      'Aerospace Engineering-Astronautical',
      'Aerospace Engineering-Aeronautical',
    ]);
    expect(programsForMajor(index, 'Basket Weaving')).toEqual([]);
  });

  it('finds the sheet that could not be read for a major and year', () => {
    expect(unparsedEntryFor(index, 'Aerospace Engineering', 2029)?.id).toBe(
      'ae-astro-2029',
    );
    expect(unparsedEntryFor(index, 'Aerospace Engineering', 2030)).toBeNull();
    expect(unparsedEntryFor(index, 'Computer Science', null)).toBeNull();
  });
});
