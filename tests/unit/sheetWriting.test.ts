import { describe, it, expect } from 'vitest';
import {
  courseWriting,
  fitText,
  hasWriting,
  withoutWriting,
  writtenKey,
} from '../../src/services/degree/sheet/writing';
import { readSheetConfig } from '../../src/services/degree/sheet/sheetConfig';
import { buildSheetEntries } from '../../src/services/degree/sheet/sheetEntries';
import { CS, REQ, csSheet, record, wd } from './sheetFixtures';

const row = csSheet.boxes.find(b => b.key === CS.free(1))!;

describe('typed text', () => {
  it('takes a row once any part of it is written in', () => {
    expect(hasWriting(row, {})).toBe(false);
    expect(hasWriting(row, { [writtenKey(row.key, 'grade')]: 'A' })).toBe(true);
    expect(hasWriting(row, { [writtenKey(CS.free(2), 'grade')]: 'A' })).toBe(
      false,
    );
  });

  it('erases one row and leaves the rest', () => {
    const written = {
      [writtenKey(row.key, 'course')]: 'CS 1',
      [writtenKey(row.key, 'term')]: 'A',
      'name/1': 'Gompei',
    };
    expect(withoutWriting(row, written)).toEqual({ 'name/1': 'Gompei' });
    const other = { 'name/1': 'Gompei' };
    expect(withoutWriting(row, other)).toBe(other);
  });
});

it('writes a course the way a student would', () => {
  const [done, transfer, now] = buildSheetEntries(
    record([
      wd('CS 2022/ MA 2201', [REQ.cs]),
      wd('MA 1021', [REQ.math], { transfer: true, grade: 'L' }),
      wd('CS 2102', [REQ.cs], { inProgress: true }),
    ]),
    [],
    null,
  ).map(courseWriting);
  expect(done).toMatchObject({
    course: 'CS 2022/MA 2201',
    term: "A '25",
    grade: 'A',
  });
  expect(transfer.term).toBe('TR');
  expect(now.grade).toBe('IP');
});

it('shrinks long text to its box, within reason', () => {
  const short = fitText('CS 2102', [0, 0, 134, 10]);
  expect(
    fitText('A much longer course name than that', [0, 0, 60, 10]),
  ).toBeLessThan(short);
  expect(fitText('x'.repeat(500), [0, 0, 20, 10])).toBe(4);
});

describe('readSheetConfig', () => {
  const good = {
    schemaVersion: 3,
    sheetId: 'computer-science-2030',
    placed: { 'computer-science-2030': { 'wd:CS 1101|x': CS.free(1) } },
    written: { 'computer-science-2030': { 'name/1': 'Gompei' } },
  };

  it('reads its own format', () => {
    expect(readSheetConfig(JSON.parse(JSON.stringify(good)))).toEqual(good);
  });

  it('keeps only the sheet choice from the version before', () => {
    const old = { schemaVersion: 2, sheetId: 'x-2030', pins: { a: {} } };
    expect(readSheetConfig(old)).toEqual({
      schemaVersion: 3,
      sheetId: 'x-2030',
      placed: {},
      written: {},
    });
    expect(readSheetConfig({ ...old, sheetId: 'workday' })?.sheetId).toBeNull();
  });

  it('rejects anything else', () => {
    for (const bad of [
      null,
      [],
      'x',
      { schemaVersion: 1, buckets: [] },
      { ...good, sheetId: 4 },
      { ...good, placed: [] },
      { ...good, written: { a: { b: 1 } } },
    ])
      expect(readSheetConfig(bad)).toBeNull();
  });
});
