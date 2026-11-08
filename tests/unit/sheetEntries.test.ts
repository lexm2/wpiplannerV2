import { describe, it, expect } from 'vitest';
import { buildSheetEntries } from '../../src/services/degree/sheet/sheetEntries';
import { projectPlan } from '../../src/services/degree/degreeBuckets';
import { AcademicTerm } from '../../src/types/schedule';
import { REQ, catalogCourse, record, scheduled, wd } from './sheetFixtures';

describe('buildSheetEntries: transcript', () => {
  it('keys, sources and labels a completed course', () => {
    const [e] = buildSheetEntries(
      record([wd('CS 3013', [REQ.cs], { period: '2025 Fall A Term' })]),
      [],
      null,
    );
    expect(e).toMatchObject({
      key: 'wd:CS 3013|2025 Fall A Term',
      source: 'completed',
      code: 'CS 3013',
      codes: ['CS 3013'],
      grade: 'A',
      credits: 3,
      termLabel: "A '25",
      year: 2025,
      requirementNames: [REQ.cs],
      categories: ['major_specific'],
    });
  });

  it('marks transfer and in-progress courses', () => {
    const entries = buildSheetEntries(
      record([
        wd('MA 1021', [REQ.math], { transfer: true, grade: 'L' }),
        wd('CS 2102', [REQ.cs], { inProgress: true }),
      ]),
      [],
      null,
    );
    expect(entries[0]).toMatchObject({
      key: 'wd:MA 1021|transfer',
      source: 'transfer',
      termLabel: null,
      year: null,
    });
    expect(entries[1]).toMatchObject({ source: 'in_progress', grade: null });
  });

  it('labels a spring term with its calendar year and the previous fall year', () => {
    const [e] = buildSheetEntries(
      record([wd('CS 2102', [REQ.cs], { period: '2026 Spring C Term' })]),
      [],
      null,
    );
    expect(e.termLabel).toBe("C '26");
    expect(e.year).toBe(2025);
  });

  it('gives a semester-long course the season and year', () => {
    const [e] = buildSheetEntries(
      record([
        wd('WPE 1020', [REQ.wpe], {
          period: '2025 Fall Semester',
          credits: 0.75,
        }),
      ]),
      [],
      null,
    );
    expect(e.termLabel).toBe("Fall '25");
  });

  it('keeps a cross-listed course as one entry with every code', () => {
    const [e] = buildSheetEntries(
      record([wd('CS 2022/ MA 2201', [REQ.cs])]),
      [],
      null,
    );
    expect(e.code).toBe('CS 2022/ MA 2201');
    expect(e.codes).toEqual(['CS 2022', 'MA 2201']);
  });

  it('derives categories once per kind, in requirement order', () => {
    const [e] = buildSheetEntries(
      record([wd('CS 1101', [REQ.cs, REQ.free, REQ.total, REQ.cs])]),
      [],
      null,
    );
    expect(e.categories).toEqual([
      'major_specific',
      'free_electives',
      'total_credits',
    ]);
  });

  it('keeps keys unique if the record repeats one', () => {
    const entries = buildSheetEntries(
      record([wd('CS 1101', [REQ.cs]), wd('CS 1101', [REQ.cs])]),
      [],
      null,
    );
    expect(new Set(entries.map(e => e.key)).size).toBe(2);
  });

  it('builds nothing without a record or schedule', () => {
    expect(buildSheetEntries(null, [], null)).toEqual([]);
  });
});

describe('buildSheetEntries: schedule', () => {
  it('adds scheduled courses keyed by catalog id, after the transcript', () => {
    const entries = buildSheetEntries(
      record([wd('CS 1101', [REQ.cs])]),
      [scheduled(catalogCourse('CS', '2102'), AcademicTerm.C)],
      2026,
    );
    expect(entries.map(e => e.key)).toEqual([
      'wd:CS 1101|2025 Fall A Term',
      'sc:CS-2102-2026',
    ]);
    expect(entries[1]).toMatchObject({
      source: 'schedule',
      code: 'CS 2102',
      categories: [],
      requirementNames: [],
      termLabel: "C '27",
    });
  });

  it('puts fall terms in the schedule year and C/D in the next', () => {
    const label = (t: AcademicTerm) =>
      buildSheetEntries(
        null,
        [scheduled(catalogCourse('CS', '2102'), t)],
        2026,
      )[0].termLabel;
    expect(label(AcademicTerm.A)).toBe("A '26");
    expect(label(AcademicTerm.B)).toBe("B '26");
    expect(label(AcademicTerm.D)).toBe("D '27");
    expect(label(AcademicTerm.F)).toBe("Fall '26");
    expect(label(AcademicTerm.S)).toBe("Spring '27");
  });

  it('has no term label when no section is chosen', () => {
    const sc = scheduled(catalogCourse('CS', '2102'));
    sc.selected = {};
    expect(buildSheetEntries(null, [sc], 2026)[0].termLabel).toBeNull();
  });

  it('falls back to the course year without a schedule year', () => {
    const [e] = buildSheetEntries(
      null,
      [scheduled(catalogCourse('CS', '2102'), AcademicTerm.C)],
      null,
    );
    expect(e.termLabel).toBe("C '27");
    expect(e.year).toBe(2026);
  });

  it('skips a course already on the transcript, in either of its codes', () => {
    const entries = buildSheetEntries(
      record([wd('CS 2022/ MA 2201', [REQ.cs])]),
      [
        scheduled(catalogCourse('CS', '2022')),
        scheduled(catalogCourse('MA', '2201', ['CS 2022'])),
      ],
      2026,
    );
    expect(entries).toHaveLength(1);
  });

  it('counts a cross-listed pair in the schedule once, with both codes', () => {
    const entries = buildSheetEntries(
      null,
      [
        scheduled(catalogCourse('CS', '2022', ['MA 2201'])),
        scheduled(catalogCourse('MA', '2201', ['CS 2022'])),
      ],
      2026,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].codes).toEqual(['CS 2022', 'MA 2201']);
  });

  it('agrees with projectPlan on which courses count', () => {
    const rec = record([wd('CS 1101', [REQ.cs])]);
    const picks = [
      scheduled(catalogCourse('CS', '1101')),
      scheduled(catalogCourse('CS', '2102')),
      scheduled(catalogCourse('MA', '2201', ['CS 2022'])),
      scheduled(catalogCourse('CS', '2022', ['MA 2201'])),
    ];
    const scheduleEntries = buildSheetEntries(rec, picks, 2026).filter(
      e => e.source === 'schedule',
    );
    expect(scheduleEntries).toHaveLength(projectPlan(rec, picks).courses);
  });
});
