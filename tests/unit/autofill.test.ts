import { describe, expect, it } from 'vitest';
import { autofill } from '../../src/services/degree/sheet/autofill';
import { fillSheet } from '../../src/services/degree/sheet/fillSheet';
import { placeAll } from '../../src/services/degree/sheet/placement';
import { buildSheetEntries } from '../../src/services/degree/sheet/sheetEntries';
import { writtenKey } from '../../src/services/degree/sheet/writing';
import {
  CS,
  REQ,
  catalogCourse,
  csSheet,
  record,
  scheduled,
  wd,
} from './sheetFixtures';
import { placesFor } from './autofillFixtures';

describe('what autofill is sure of', () => {
  it('places a course in the row that prints it', () => {
    expect(placesFor(['HU 3910', 'MA 2631'])).toEqual({
      'HU 3910': CS.huaSeminar,
      'MA 2631': CS.probability,
    });
  });

  it('places a course in a row that prints its department and level', () => {
    expect(placesFor(['CS 2102', 'CS 4341', 'MA 1021'])).toEqual({
      'CS 2102': CS.cs2000(1),
      'CS 4341': CS.cs4000(1),
      'MA 1021': CS.ma1000(1),
    });
  });

  it('places an introductory course the note names in "Any CS"', () => {
    expect(placesFor(['CS 1101'])).toEqual({ 'CS 1101': CS.anyCs });
  });

  it('places an area course, social science and wellness', () => {
    expect(
      placesFor([
        'CS 3013',
        'PSY 1400',
        { ...catalogCourse('WPE', '1099'), minCredits: 0.75 },
      ]),
    ).toEqual({
      'CS 3013': CS.systems,
      'PSY 1400': CS.ss(1),
      'WPE 1099': CS.wpe(1),
    });
  });

  it('seats two courses that share a box when one has another', () => {
    expect(placesFor(['CS 4513', 'CS 3013'])).toEqual({
      'CS 3013': CS.systems,
      'CS 4513': CS.cs4000(1),
    });
  });
});

describe('what autofill leaves to the student', () => {
  it.each([
    ['a note rules the course out', ['CS 2119']],
    ['a note allows only CS 1101 and 1102 at that level', ['CS 1004']],
    ['only one of the two counts', ['CS 2102', 'CS 2103']],
    ['both want the same last box', ['HU 3900', 'HU 3910']],
    ['a humanities row has rules of its own', ['HI 1341']],
    ['the science rows ask for a mix', ['PH 1110']],
    ['it is a graduate course', ['CS 5084x', 'CS 534']],
    ['nothing on the sheet names it', ['BUS 1010']],
    ['Workday may not count it as physical education', ['WPE 1601']],
  ])('when %s', (_, codes) => {
    expect(placesFor(codes)).toEqual({});
  });

  it('when the course could count in two sections', () => {
    expect(placesFor([catalogCourse('CS', '2022', ['MA 2201'])])).toEqual({});
    // An area course that is also a social science.
    expect(placesFor(['GOV 2315'])).toEqual({});
  });

  it('when only its other code fits', () => {
    expect(placesFor([catalogCourse('ZZ', '2501', ['PSY 2501'])])).toEqual({});
  });

  it('when it is not a full 1/3 unit', () => {
    expect(
      placesFor([{ ...catalogCourse('CS', '2102'), minCredits: 1 }]),
    ).toEqual({});
  });

  it('the courses Workday lists but gives no place', () => {
    const transcript = record([wd('MA 1021', [REQ.unused])]);
    expect(placesFor([], { transcript })).toEqual({});
  });
});

describe('what is already on the sheet', () => {
  it('is never moved or written over', () => {
    const written = {
      [writtenKey(CS.cs2000(1), 'course')]: 'something else',
    };
    expect(
      placesFor(['CS 2102', 'CS 2223'], {
        written,
        placements: { 'sc:CS-2223-2026': CS.cs2000(2) },
      }),
    ).toEqual({ 'CS 2102': CS.cs2000(3) });
  });

  it('is not added again when the student typed it in', () => {
    const written = { [writtenKey(CS.free(1), 'course')]: 'cs2102' };
    expect(placesFor(['CS 2102'], { written })).toEqual({});
  });

  it('stays put when the others are placed', () => {
    const entries = buildSheetEntries(
      record([wd('CS 2223', [REQ.cs])]),
      [scheduled(catalogCourse('CS', '4341'))],
      2026,
    );
    const fill = fillSheet(csSheet, entries, {});
    const after = fillSheet(
      csSheet,
      entries,
      placeAll({}, fill, autofill(csSheet, fill, {})),
    );
    expect(after.placed).toMatchObject({
      ...fill.placed,
      [CS.cs4000(1)]: { code: 'CS 4341' },
    });
    expect(after.list).toEqual([]);
  });
});
