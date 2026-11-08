import { describe, it, expect } from 'vitest';
import {
  TRACKING_SHEET_INDEX_URL,
  sheetFromRecord,
} from '../../src/services/degree/sheet/sheetFromRecord';
import { buildSheetEntries } from '../../src/services/degree/sheet/sheetEntries';
import { fillSheet } from '../../src/services/degree/sheet/fillSheet';
import { sheetSlots } from '../../src/services/degree/sheet/sheetAccepts';
import { classifyCategory } from '../../src/services/degree/academicProgressParser';
import type {
  AppliedCourse,
  Requirement,
  StudentRecord,
} from '../../src/types/degree';
import { REQ, record, wd } from './sheetFixtures';

function req(
  rawName: string,
  opts: Partial<Requirement> & { applied?: AppliedCourse[] } = {},
): Requirement {
  const { applied, ...rest } = opts;
  return {
    rawName,
    category: classifyCategory(rawName),
    scope: 'WPI',
    name: rawName,
    status: 'not_satisfied',
    creditsRequired: null,
    creditsRemaining: null,
    coursesRemaining: null,
    appliedCourses: applied ?? [],
    ...rest,
  };
}

/** Records the way the parser makes them: courses shared with their requirements. */
function workdayRecord(): StudentRecord {
  const hu = wd('HU 1100', [REQ.hua]);
  const wpe = [1, 2, 3, 4, 5].map(n =>
    wd(`WPE 10${n}0`, [REQ.wpe], { credits: 0.75 }),
  );
  const core = [wd('CS 2102', [REQ.cs]), wd('CS 3013', [REQ.cs])];
  const math = wd('MA 1021', [REQ.math, REQ.cs]);
  return record([hu, ...wpe, ...core, math], {
    requirements: [
      req(REQ.total, { creditsRequired: 120 }),
      req('WPI Residency Requirement', { creditsRequired: 60 }),
      req(REQ.hua, {
        name: 'Humanities and Arts',
        creditsRequired: 18,
        status: 'in_progress',
        creditsRemaining: 15,
        applied: [hu],
      }),
      req('WPI Humanities and Arts Completion', {}),
      req(REQ.wpe, {
        name: 'Physical Education',
        creditsRequired: 3,
        status: 'satisfied',
        applied: wpe,
      }),
      req(REQ.ss, { name: 'Social Science', creditsRequired: 6 }),
      req(REQ.cs, {
        name: 'Core',
        scope: 'Computer Science',
        creditsRequired: 9,
        status: 'in_progress',
        coursesRemaining: 1,
        applied: [...core, math],
      }),
      req(REQ.math, {
        name: 'Mathematics',
        scope: 'Computer Science',
        creditsRequired: 3,
        status: 'satisfied',
        applied: [math],
      }),
      req(REQ.free, {
        name: 'Free Electives',
        creditsRequired: null,
        coursesRemaining: 2,
      }),
      req(REQ.unused, {}),
    ],
  });
}

describe('sheetFromRecord', () => {
  const sheet = sheetFromRecord(workdayRecord());
  const section = (id: string) => sheet.sections.find(s => s.id === id)!;

  it('describes the sheet from the record', () => {
    expect(sheet).toMatchObject({
      id: 'workday:computer-science',
      program: 'Computer Science',
      title: 'Computer Science (BS)',
      classYear: 2029,
      concentration: null,
      notes: [],
      source: { url: TRACKING_SHEET_INDEX_URL },
    });
  });

  it('drops totals, completions and unused; gen-ed first, then the major', () => {
    expect(sheet.sections.map(s => [s.id, s.kind, s.column])).toEqual([
      ['humanities-and-arts', 'hua', 0],
      ['physical-education', 'wpe', 0],
      ['social-science', 'social_science', 0],
      ['free-electives', 'free_electives', 0],
      ['core', 'major', 1],
      ['mathematics', 'major', 1],
    ]);
  });

  it('numbers slots 1..N in reading order', () => {
    const keys = sheetSlots(sheet).map(s => s.key);
    expect(keys).toEqual(keys.map((_, i) => String(i + 1)));
  });

  it('sizes sections by credits, but never below the courses applied', () => {
    const slots = (id: string) =>
      section(id).content.filter(c => c.type === 'slot');
    expect(slots('humanities-and-arts')).toHaveLength(6);
    // 3 credits of WPE is four slots at 0.75, but Workday applied five courses.
    expect(slots('physical-education')).toHaveLength(5);
    expect(slots('core')).toHaveLength(3);
    expect(slots('mathematics')).toHaveLength(1);
  });

  it('uses applied plus remaining courses when credits are unknown, at least one', () => {
    expect(
      section('free-electives').content.filter(c => c.type === 'slot'),
    ).toHaveLength(2);
    const bare = sheetFromRecord(
      record([], { requirements: [req(REQ.ss, { name: 'Social Science' })] }),
    );
    expect(
      bare.sections[0].content.filter(c => c.type === 'slot'),
    ).toHaveLength(1);
  });

  it('gives WPE slots 0.75 credits and 1/12 unit, others 3 and 1/3', () => {
    const slot = (id: string) =>
      section(id).content.find(c => c.type === 'slot') as {
        credits: number;
        unitsLabel: string;
      };
    expect(slot('physical-education')).toMatchObject({
      credits: 0.75,
      unitsLabel: '1/12',
    });
    expect(slot('core')).toMatchObject({ credits: 3, unitsLabel: '1/3' });
  });

  it("opens each section with Workday's own status", () => {
    const first = (id: string) => section(id).content[0];
    expect(first('humanities-and-arts')).toEqual({
      type: 'text',
      text: 'Workday: In progress, 15 credits remaining',
    });
    expect(first('physical-education')).toEqual({
      type: 'text',
      text: 'Workday: Satisfied',
    });
    expect(first('core')).toEqual({
      type: 'text',
      text: 'Workday: In progress, 1 course remaining',
    });
    expect(first('social-science')).toEqual({
      type: 'text',
      text: 'Workday: Not satisfied',
    });
  });

  it('makes a section accept the courses Workday applied, in canonical form', () => {
    expect(section('core').accepts).toEqual({
      courses: ['CS 2102', 'CS 3013', 'MA 1021'],
    });
    expect(section('social-science').accepts).toBeUndefined();
  });

  it('is filled back where Workday put the courses', () => {
    const rec = workdayRecord();
    const fill = fillSheet(
      sheetFromRecord(rec),
      buildSheetEntries(rec, [], null),
      {},
    );
    const at = (id: string) =>
      sheetSlots(sheet)
        .filter(s => s.section.id === id)
        .map(s => fill.placed[s.key]?.entry.code ?? null);
    expect(at('humanities-and-arts').filter(Boolean)).toEqual(['HU 1100']);
    expect(at('physical-education')).toEqual([
      'WPE 1010',
      'WPE 1020',
      'WPE 1030',
      'WPE 1040',
      'WPE 1050',
    ]);
    // MA 1021 counts for two requirements and sits in the first; the second
    // shows empty, which is why each section carries Workday's own status.
    expect(at('core').sort()).toEqual(['CS 2102', 'CS 3013', 'MA 1021']);
    expect(at('mathematics')).toEqual([null]);
    expect(fill.rail).toEqual([]);
  });

  it('numbers a duplicate section name apart', () => {
    const rec = record([], {
      requirements: [
        req('Computer Science - Electives A', { name: 'Electives' }),
        req('Computer Science - Electives B', { name: 'Electives' }),
      ],
    });
    expect(sheetFromRecord(rec).sections.map(s => s.id)).toEqual([
      'electives',
      'electives-2',
    ]);
  });

  it('has class year 0 when the record has no WPI term', () => {
    expect(sheetFromRecord(record([])).classYear).toBe(0);
  });

  it('titles a record without a degree by its major alone', () => {
    expect(sheetFromRecord(record([], { degree: '' })).title).toBe(
      'Computer Science',
    );
  });
});
