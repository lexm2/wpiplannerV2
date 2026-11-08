import { describe, it, expect } from 'vitest';
import {
  layoutSheet,
  unnumberedNotes,
} from '../../src/services/degree/sheet/sheetLayout';
import { businessSheet, csSheet } from './sheetFixtures';
import policy2028 from '../../public/tracking-sheets/policy-studies-2028.json';
import type { TrackingSheet } from '../../src/types/trackingSheet';

const ids = (blocks: { section: { id: string }; continued: boolean }[]) =>
  blocks.map(b => `${b.section.id}${b.continued ? '+' : ''}`);

describe('layoutSheet', () => {
  it('puts the rest of a split section at the top of the right column', () => {
    const { columns } = layoutSheet(csSheet);
    expect(ids(columns[0]).at(-1)).toBe('computer-science');
    expect(columns[0].at(-1)).toMatchObject({ from: 0, to: 12, split: true });
    expect(ids(columns[1])[0]).toBe('computer-science+');
    expect(columns[1][0]).toMatchObject({ from: 12, continued: true });
    expect(columns[1][0].to).toBe(
      csSheet.sections.find(s => s.id === 'computer-science')!.content.length,
    );
  });

  it('shows every item of every section exactly once', () => {
    for (const sheet of [csSheet, businessSheet]) {
      const shown = new Map<string, number>();
      for (const block of layoutSheet(sheet).columns.flat())
        shown.set(
          block.section.id,
          (shown.get(block.section.id) ?? 0) + block.to - block.from,
        );
      for (const section of sheet.sections)
        expect(shown.get(section.id)).toBe(section.content.length);
    }
  });

  it('keeps sections in their columns and group bands among them', () => {
    const { columns } = layoutSheet(policy2028 as unknown as TrackingSheet);
    expect(ids(columns[1])[0]).toBe('disciplinary-foundational-courses');
    expect(columns[1][1].section.group).toBe(
      'disciplinary-foundational-courses',
    );
  });

  it('collects the numbered notes for the end of the right column', () => {
    const { notes } = layoutSheet(csSheet);
    expect(notes?.notes[0].n).toBe(1);
    expect(notes?.notes.every(n => n.text.length > 0)).toBe(true);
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
