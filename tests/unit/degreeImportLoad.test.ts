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

it('drops a record an older parser saved', () => {
  const saved = {
    ...parseAcademicProgress([
      ['Requirement'],
      ['WPI Residency', 'In Progress', 'None', 'CS 1102 - Design'],
    ]),
    schemaVersion: 1,
  };
  const saveDegreeRecord = vi.fn();
  const storage = {
    loadDegreeRecord: () => ({ valid: true, data: saved }),
    saveDegreeRecord,
  } as unknown as TransactionalStorageManager;

  new DegreeImportService(storage, {} as ScheduleManagementService).load();

  expect(degreeState.record).toBeNull();
  expect(saveDegreeRecord).toHaveBeenCalledWith(null);
});
