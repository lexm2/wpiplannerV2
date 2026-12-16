import { afterEach, expect, it } from 'vitest';
import type { TransactionalStorageManager } from '../../src/core/storage/TransactionalStorageManager';
import type { ScheduleManagementService } from '../../src/services/selection/ScheduleManagementService';
import { DegreeImportService } from '../../src/services/degree/degreeImportService';
import { parseAcademicProgress } from '../../src/services/degree/academicProgressParser';
import { degreeState } from '../../src/svelte/degree/degreeState.svelte';

afterEach(() => {
  degreeState.record = null;
  degreeState.status = 'empty';
});

it('drops lines that name no course from a record saved with them', () => {
  const saved = parseAcademicProgress([
    ['Requirement'],
    ['WPI Residency', 'In Progress', 'None', 'CS 1102 - Design', '', '3', 'A'],
  ]);
  saved.courses.push({ ...saved.courses[0], code: 'Graded', title: 'Lecture' });
  const storage = {
    loadDegreeRecord: () => ({ valid: true, data: saved }),
  } as unknown as TransactionalStorageManager;

  new DegreeImportService(storage, {} as ScheduleManagementService).load();

  expect(degreeState.record?.courses.map(c => c.code)).toEqual(['CS 1102']);
});
