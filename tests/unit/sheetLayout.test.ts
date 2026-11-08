import { describe, it, expect } from 'vitest';
import {
  balanceColumns,
  columnCount,
  layoutSheet,
  rulesFold,
  unnumberedNotes,
} from '../../src/services/degree/sheet/sheetLayout';
import { businessSheet, csSheet } from './sheetFixtures';
import policy2028 from '../../public/tracking-sheets/policy-studies-2028.json';
import type { TrackingSheet } from '../../src/types/trackingSheet';

const policySheet = policy2028 as unknown as TrackingSheet;
const section = (sheet: TrackingSheet, id: string) =>
  sheet.sections.find(s => s.id === id)!;

describe('layoutSheet', () => {
  it('keeps every section whole, once, in the order the sheet reads', () => {
    for (const sheet of [csSheet, businessSheet, policySheet])
      expect(layoutSheet(sheet).blocks.flat()).toEqual(sheet.sections);
  });

  it('keeps a group band and every section under it together', () => {
    const { blocks } = layoutSheet(policySheet);
    const group = blocks.find(b => b[0].kind === 'group')!;
    expect(group.map(s => s.id)).toEqual([
      'disciplinary-foundational-courses',
      'core-government-courses',
      'government-elective-courses',
      'economics',
    ]);
    expect(blocks.filter(b => b.length > 1)).toHaveLength(1);
  });

  it('collects the numbered notes', () => {
    const { notes } = layoutSheet(csSheet);
    expect(notes[0].n).toBe(1);
    expect(notes.every(n => n.text.length > 0)).toBe(true);
  });
});

describe('rulesFold', () => {
  it('folds paragraphs of policy but not a line a course is placed by', () => {
    expect(rulesFold(section(csSheet, 'humanities-and-arts'))).toBe(true);
    expect(rulesFold(section(csSheet, 'social-science'))).toBe(false);
    expect(rulesFold(section(csSheet, 'computer-science'))).toBe(false);
  });
});

describe('columnCount', () => {
  it('fits as many columns as the width holds, and always one', () => {
    expect(columnCount(0)).toBe(1);
    // A 1280px window beside the To place rail, then a 2560px one.
    expect(columnCount(60.5)).toBe(2);
    expect(columnCount(140.5)).toBe(4);
  });
});

describe('balanceColumns', () => {
  const ids = (columns: TrackingSheet['sections'][][]) =>
    columns.map(c => c.flat().map(s => s.id));

  it('splits the blocks in order, every column used', () => {
    const { blocks } = layoutSheet(policySheet);
    for (const n of [1, 2, 3, 4, 5]) {
      const columns = balanceColumns(blocks, n);
      expect(columns).toHaveLength(n);
      expect(columns.every(c => c.length > 0)).toBe(true);
      expect(columns.flat()).toEqual(blocks);
    }
  });

  it('gives the long major section a column of its own when there are four', () => {
    const columns = balanceColumns(layoutSheet(csSheet).blocks, 4);
    expect(ids(columns)[2]).toEqual(['computer-science']);
  });

  it('starts the major on the second of two columns', () => {
    const columns = balanceColumns(layoutSheet(csSheet).blocks, 2);
    expect(ids(columns)[1][0]).toBe('computer-science');
  });

  it('never makes more columns than there are blocks', () => {
    const blocks = layoutSheet(csSheet).blocks.slice(0, 2);
    expect(balanceColumns(blocks, 4)).toHaveLength(2);
  });
});

describe('unnumberedNotes', () => {
  it('lists the lines printed above the sections', () => {
    expect(unnumberedNotes(csSheet)).toEqual([
      'Minimum total academic credit = 15 units',
      'Residency Req.: Min. of 8 units must be completed at WPI',
    ]);
  });
});
