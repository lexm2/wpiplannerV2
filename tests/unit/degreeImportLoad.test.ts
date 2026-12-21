import { afterEach, expect, it, vi } from 'vitest';
import type { TransactionalStorageManager } from '../../src/core/storage/TransactionalStorageManager';
import type { ScheduleManagementService } from '../../src/services/selection/ScheduleManagementService';
import { DegreeImportService } from '../../src/services/degree/degreeImportService';
import { parseAcademicProgress } from '../../src/services/degree/academicProgressParser';
import { degreeState } from '../../src/svelte/degree/degreeState.svelte';

afterEach(() => {
  degreeState.record = null;
  degreeState.status = 'empty';
});

/** Loads `data` as the stored record; returns the storage's save spy. */
function load(data: unknown) {
  const saveDegreeRecord = vi.fn();
  const storage = {
    loadDegreeRecord: () => ({ valid: true, data }),
    saveDegreeRecord,
    subscribeDegree: () => undefined,
  } as unknown as TransactionalStorageManager;
  new DegreeImportService(storage, {} as ScheduleManagementService).load();
  return saveDegreeRecord;
}

it('upgrades a version 1 record instead of dropping it', () => {
  const record = parseAcademicProgress([
    ['Requirement'],
    ['WPI Residency', 'In Progress', 'None', 'CS 1102 - Design'],
  ]);
  const [course] = record.courses;
  const save = load({
    ...record,
    schemaVersion: 1,
    requirements: record.requirements.map(r => ({
      ...r,
      appliedCourses: [course],
    })),
    // Version 1 kept lines that name no course.
    courses: [course, { ...course, code: 'Transfer Elective' }],
    credits: { earned: 3, inProgress: 0, transfer: 0, required: 135 },
  });

  expect(degreeState.record).toEqual(record);
  expect(degreeState.status).toBe('ready');
  expect(save).not.toHaveBeenCalledWith(null);
});

it('preserves a newer record for recovery', () => {
  const save = load({ schemaVersion: 99, major: 'X' });
  expect(degreeState.record).toBeNull();
  expect(save).not.toHaveBeenCalled();
  expect(degreeState.errorMessage).toMatch(/newer/i);
});

it.each([1, 2])(
  'rejects invalid nested fields in v%i without deleting the record',
  schemaVersion => {
    const record = parseAcademicProgress([
      ['Requirement'],
      ['WPI Residency', 'In Progress', 'None', 'CS 1102 - Design'],
    ]);
    for (const bad of [
      { requirements: [null] },
      { courses: [null] },
      { courses: [{ ...record.courses[0], period: { year: 2026 } }] },
      { courses: [{ ...record.courses[0], satisfies: [false] }] },
    ]) {
      const save = load({ ...record, schemaVersion, ...bad });
      expect(degreeState.record).toBeNull();
      expect(save).not.toHaveBeenCalled();
      expect(degreeState.status).toBe('error');
      expect(degreeState.errorMessage).toMatch(/could not be read/i);
    }
  },
);
