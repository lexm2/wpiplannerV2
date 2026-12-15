import { describe, it, expect } from 'vitest';
import { chooseSheet } from '../../src/services/degree/sheet/sheetChoice';
import type {
  TrackingSheetIndex,
  TrackingSheetIndexEntry,
} from '../../src/types/trackingSheet';
import { record, wd, REQ } from './sheetFixtures';

const entry = (
  id: string,
  program: string,
  classYear: number,
  status: 'ok' | 'unparsed' = 'ok',
): TrackingSheetIndexEntry => ({
  id,
  program,
  concentration: null,
  classYear,
  url: 'https://example.test/x.pdf',
  page: 1,
  status,
});
const index: TrackingSheetIndex = {
  parserVersion: 3,
  sheets: [
    entry('computer-science-2029', 'Computer Science', 2029),
    entry('computer-science-2030', 'Computer Science', 2030),
  ],
};
// The fixtures' first term is 2025 Fall A, so class of 2029.
const rec = record([wd('CS 1101', [REQ.cs])]);

describe('chooseSheet', () => {
  it('has nothing to show without a record or a chosen sheet', () => {
    expect(chooseSheet(null, null, index)).toEqual({ kind: 'none' });
    expect(chooseSheet('workday', null, index)).toEqual({ kind: 'none' });
  });

  it('honours a chosen sheet, with or without a record', () => {
    expect(chooseSheet('computer-science-2030', null, index)).toEqual({
      kind: 'sheet',
      id: 'computer-science-2030',
      chosen: true,
    });
    expect(chooseSheet('computer-science-2030', rec, index)).toMatchObject({
      id: 'computer-science-2030',
    });
  });

  it('trusts a chosen sheet before the index has loaded', () => {
    expect(chooseSheet('computer-science-2030', null, null)).toMatchObject({
      kind: 'sheet',
    });
  });

  it('drops a chosen sheet the index no longer lists', () => {
    expect(chooseSheet('gone-2029', rec, index)).toMatchObject({
      id: 'computer-science-2029',
      chosen: false,
    });
    expect(chooseSheet('gone-2029', null, index)).toEqual({ kind: 'none' });
  });

  it('matches the record automatically once the index is here', () => {
    expect(chooseSheet(null, rec, null)).toEqual({ kind: 'waiting' });
    expect(chooseSheet(null, rec, index)).toEqual({
      kind: 'sheet',
      id: 'computer-science-2029',
      chosen: false,
    });
  });

  it('falls back to Workday when the student asks for it', () => {
    expect(chooseSheet('workday', rec, index)).toEqual({
      kind: 'workday',
      why: { kind: 'chosen' },
    });
  });

  it('explains why there is no sheet for the major', () => {
    const other = record([wd('XX 1000', [REQ.cs])], {
      major: 'Basket Weaving',
    });
    expect(chooseSheet(null, other, index)).toEqual({
      kind: 'workday',
      why: {
        kind: 'unmatched',
        reason: 'no_program',
        availableYears: [],
        unreadable: null,
      },
    });
  });

  it('offers the choices when a year has several sheets', () => {
    const twin: TrackingSheetIndex = {
      ...index,
      sheets: [
        entry('cs-a-2029', 'Computer Science', 2029),
        entry('cs-b-2029', 'Computer Science', 2029),
      ],
    };
    const result = chooseSheet(null, rec, twin);
    expect(result).toMatchObject({
      kind: 'workday',
      why: { kind: 'choices' },
    });
  });
});
