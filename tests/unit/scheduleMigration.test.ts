/**
 * The read-time storage migration, run against a capture of the real on-disk
 * shape (`tests/fixtures/legacy-schedules.json`).
 *
 * Standalone by design: the fixture is plain JSON, and the only things under
 * test are `migrateStoredSchedule` and the Set replacer/reviver pair. No
 * IndexedDB, no LZString, no worker, no ProfileStateManager, no import/export
 * path. If this file needs the app booted to run, the migration has stopped
 * being a pure function and that is itself the bug.
 *
 * The fixture was captured by dumping the `schedules` object store of a real
 * profile and decompressing `serializedData`; the edge-case row was derived
 * from those same real courses.
 *
 * Each row is NAMED for the stored schema version whose shape it holds:
 * `v2-*`, the three parallel selected* fields, the shape the captured data is
 * in, and `v3-*`, the keyed `selected` map with each period's instructors in
 * one `professor` string. The v3 row is v2-edge-cases run through the v3
 * migration, with one period made co-taught and one unassigned. Adding a rung
 * means adding a row alongside; older versions are settled history and are
 * not re-litigated here.
 *
 * The names are the only version marker: every row's `schemaVersion` is
 * deliberately undefined, because they predate stamping, which is the case
 * every current user is in.
 */
import { describe, it, expect } from 'vitest';
import {
  migrateStoredSchedule,
  SCHEDULE_SCHEMA_VERSION,
} from '../../src/core/storage/scheduleMigration';
import { setReplacer, setReviver } from '../../src/utils/jsonSerializer';
import { parseCourse } from '../../src/services/data/parseCatalog';
import type { RawCourse } from '../../src/types/rawData';
import fixture from '../fixtures/legacy-schedules.json';

type Row = {
  id: string;
  timestamp: number;
  compressed: boolean;
  schedule: unknown;
};

const rows = fixture as unknown as Row[];

/** Rows are addressed by the version in their name, not by their opaque id. */
const row = (name: string) =>
  rows.find(r => (r.schedule as any).name === name)!;

/** Re-hydrates a fixture row the way the storage layer does, Sets and all. */
function revive(fixtureRow: Row): Record<string, any> {
  return JSON.parse(JSON.stringify(fixtureRow.schedule), setReviver);
}

function migrate(fixtureRow: Row, version?: number): Record<string, any> {
  return migrateStoredSchedule(revive(fixtureRow), version) as Record<
    string,
    any
  >;
}

const courseById = (schedule: Record<string, any>, id: string) =>
  schedule.selectedCourses.find((sc: any) => sc.course.id === id);

describe('migrateStoredSchedule', () => {
  it('preserves every component selection in a real captured profile', () => {
    const out = migrate(row('v2-schedule'));
    const numbers = (sc: any) =>
      Object.fromEntries(
        Object.entries(sc.selected).map(([k, v]: any) => [k, v.number]),
      );

    // One course per selection shape the wizard can produce.
    expect(
      out.selectedCourses.map((sc: any) => [sc.course.id, numbers(sc)]),
    ).toEqual([
      ['CH-1010-2025', { lecture: 'AL01', discussion: 'AD02', lab: 'AX02' }],
      ['AE-2320-2025', { lecture: 'CL01', lab: 'CX01' }],
      ['BB-2920-2025', { lecture: 'A01', discussion: 'CD01' }],
      ['AB-1531-2025', { lecture: 'A01' }],
      ['BB-1801-2025', { lab: 'BX01' }], // standalone lab fills the lab slot
      ['CS-1101-2025', {}], // selected, nothing picked
    ]);
  });

  it('drops the old fields and leaves unfilled kinds absent, not undefined', () => {
    const out = migrate(row('v2-schedule'));

    for (const sc of out.selectedCourses) {
      expect('selectedLecture' in sc).toBe(false);
      expect('selectedDiscussion' in sc).toBe(false);
      expect('selectedLab' in sc).toBe(false);
    }

    // An absent key, so Object.keys stays meaningful and nothing serializes
    // an empty slot.
    const lecOnly = courseById(out, 'AB-1531-2025');
    expect(Object.keys(lecOnly.selected)).toEqual(['lecture']);
    expect('lab' in lecOnly.selected).toBe(false);

    expect(Object.keys(courseById(out, 'CS-1101-2025').selected)).toEqual([]);
  });

  it('carries through the fields that are not selections', () => {
    const out = migrate(row('v2-schedule'));
    const ch = courseById(out, 'CH-1010-2025');

    expect(ch.customColor).toBe('#ff8800');
    expect(ch.lockedSections).toBeInstanceOf(Set);
    expect([...ch.lockedSections]).toEqual(['334625']);
    expect(ch.course.lectures.length).toBeGreaterThan(0);

    // Schedule-level fields the migration has no business touching.
    expect(out.name).toBe('v2-schedule');
    expect(out.year).toBe(2026);
    expect(out.localEvents).toEqual([]);
    expect(out.generatedSchedules).toEqual([]);
  });

  it('preserves allowedTerms, isRequired and a stale CRN', () => {
    const out = migrate(row('v2-edge-cases'));

    const pinned = courseById(out, 'AE-2320-2025');
    expect(pinned.isRequired).toBe(true);
    expect(pinned.allowedTerms).toEqual(['C']);

    // A section whose CRN no longer exists in the catalog is not the
    // migration's problem - resolveCourseReferences drops it later.
    const stale = courseById(out, 'BB-2920-2025');
    expect(stale.selected.lecture.crn).toBe(999999);
    expect(stale.customColor).toBe('#00b3a4');
  });

  it('leaves a course with no selection fields at all alone', () => {
    const out = migrate(row('v2-edge-cases'));
    const corrupt = out.selectedCourses[2];

    expect(corrupt.course.id).toBe('AB-1531-2025');
    expect(corrupt.isRequired).toBe(false);
    expect('selectedLecture' in corrupt).toBe(false);
    // Nothing to migrate, so nothing is invented either.
    expect('selected' in corrupt).toBe(false);
  });

  describe('instructor lists (v4)', () => {
    /** Every period anywhere under the schedule. */
    const periods = (value: unknown): Record<string, unknown>[] => {
      if (Array.isArray(value)) return value.flatMap(periods);
      if (!value || typeof value !== 'object' || value instanceof Set)
        return [];
      return Object.entries(value).flatMap(([key, child]) =>
        key === 'periods' && Array.isArray(child) ? child : periods(child),
      );
    };

    it('splits co-instructors and drops the no-instructor placeholder', () => {
      const out = migrate(row('v3-edge-cases'));
      const ae = courseById(out, 'AE-2320-2025');
      const bb = courseById(out, 'BB-2920-2025');

      expect(ae.selected.lecture.periods[0].instructors).toEqual([
        'Ye Lu',
        'Inna Nechipurenko',
      ]);
      expect(bb.selected.lecture.periods[0].instructors).toEqual([]);
    });

    it('leaves no period with the old field, in any row', () => {
      for (const fixtureRow of rows) {
        for (const period of periods(migrate(fixtureRow))) {
          expect('professor' in period).toBe(false);
          expect(Array.isArray(period.instructors)).toBe(true);
        }
      }
    });

    it('keeps a single name as one instructor', () => {
      const out = migrate(row('v2-schedule'));
      const names = new Set(
        periods(out).flatMap(p => p.instructors as string[]),
      );
      expect(names.has('Sanath Wijerathna')).toBe(true);
      expect(names.has('Not Assigned')).toBe(false);
    });
  });

  // A course the catalog no longer lists is used as stored, so the stored copy
  // needs every field the app reads unguarded: all those the parser fills in
  // for a catalog row without them. A new one needs its default here too.
  it('gives a stored course and its sections every field the catalog has', () => {
    const bare = parseCourse(
      {
        id: 'X-1',
        number: '1',
        name: 'X',
        lectures: [{ section: { number: 'A01', periods: [{}] } }],
      } as unknown as RawCourse,
      { abbreviation: 'X', name: 'X' },
    );
    const filled = (value: object) =>
      Object.entries(value)
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([key]) => key);

    const schedule = migrate(row('v3-edge-cases'));
    const { course, selected } = courseById(schedule, 'AE-2320-2025');
    const section = bare.lectures![0].section;
    expect(Object.keys(course)).toEqual(expect.arrayContaining(filled(bare)));
    for (const copy of [selected.lecture, course.lectures[0].section]) {
      expect(Object.keys(copy)).toEqual(
        expect.arrayContaining(filled(section)),
      );
      expect(Object.keys(copy.periods[0])).toEqual(
        expect.arrayContaining(filled(section.periods[0])),
      );
    }
  });

  it('is idempotent', () => {
    for (const name of ['v2-schedule', 'v3-edge-cases']) {
      const once = migrate(row(name));
      const twice = migrateStoredSchedule(once);
      expect(twice).toEqual(once);
    }
  });

  describe('version stamp', () => {
    it('skips rows already stamped at the current version', () => {
      const revived = revive(row('v2-schedule'));
      const out = migrateStoredSchedule(revived, SCHEDULE_SCHEMA_VERSION);

      // Short-circuited, so the v2 fields are still sitting there.
      expect(out).toBe(revived);
      expect('selectedLecture' in (out as any).selectedCourses[0]).toBe(true);
    });

    it('migrates rows stamped older than the current version', () => {
      const out = migrateStoredSchedule(
        revive(row('v2-schedule')),
        SCHEDULE_SCHEMA_VERSION - 1,
      ) as Record<string, any>;
      expect(out.selectedCourses[0].selected.lecture.number).toBe('AL01');
    });

    it('treats an unstamped row as the oldest possible', () => {
      const out = migrate(row('v2-schedule'), undefined);
      expect('selectedLecture' in out.selectedCourses[0]).toBe(false);
      expect(out.selectedCourses[0].selected.lecture.number).toBe('AL01');
    });
  });

  describe('robustness', () => {
    it('passes through a schedule with no courses', () => {
      const out = migrate(row('v2-tutorial'));
      expect(out.selectedCourses).toEqual([]);
      expect(out.name).toBe('v2-tutorial');
    });

    it('never throws on input it cannot understand', () => {
      for (const junk of [
        null,
        undefined,
        42,
        'nope',
        [],
        {},
        { selectedCourses: 'no' },
      ]) {
        expect(() => migrateStoredSchedule(junk)).not.toThrow();
      }
      expect(
        migrateStoredSchedule({ selectedCourses: [null, 7] } as any),
      ).toEqual({
        selectedCourses: [null, 7],
      });
    });
  });

  /**
   * The regression guard for the whole storage design: everything the
   * migration produces has to survive the replacer/reviver pair unchanged.
   * jsonSerializer knows about `Set` and nothing else, so a Map-shaped field
   * would stringify to `{}` and revive as an empty object - silently, at five
   * separate boundaries (storage worker, IDB load, undo/redo, deepClone,
   * tutorial snapshots). This assertion is what makes that unrepresentable.
   */
  it('round-trips through the Set replacer/reviver unchanged', () => {
    for (const row of rows) {
      const migrated = migrateStoredSchedule(revive(row));
      const roundTripped = JSON.parse(
        JSON.stringify(migrated, setReplacer),
        setReviver,
      );
      expect(roundTripped).toEqual(migrated);
    }
  });

  it('keeps Sets as Sets across that round trip', () => {
    const migrated = migrate(row('v2-schedule'));
    const roundTripped = JSON.parse(
      JSON.stringify(migrated, setReplacer),
      setReviver,
    );
    const ch = courseById(roundTripped, 'CH-1010-2025');

    expect(ch.lockedSections).toBeInstanceOf(Set);
    expect([...ch.lockedSections]).toEqual(['334625']);
    // Sets are pervasive deeper in the graph too, not just on lockedSections.
    expect(ch.selected.lecture.periods[0].days).toBeInstanceOf(Set);
  });
});
