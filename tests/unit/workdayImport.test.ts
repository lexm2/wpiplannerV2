import { expect, it, vi } from 'vitest';
import { DegreeImportService } from '../../src/services/degree/degreeImportService';
import { degreeSheetService } from '../../src/services/degree/degreeSheetService';
import { ScheduleManagementService } from '../../src/services/selection/ScheduleManagementService';
import { fakeStorage, makeProfileStateManager } from './profileStateFixtures';
import { catalogCourse, scheduled } from './sheetFixtures';
import { modalState } from '../../src/svelte/modals/modalState.svelte';
import { degreeState } from '../../src/svelte/degree/degreeState.svelte';
import * as workday from '../../src/services/degree/workdaySchedule';
import * as reader from '../../src/services/degree/xlsxReader';

it('opens only the newest imported schedule and reports one active year', async () => {
  const { storage } = fakeStorage();
  storage.subscribeDegree = vi.fn();
  storage.saveDegreeRecord = vi.fn(() => ({ success: true }));
  const schedules = new ScheduleManagementService(
    makeProfileStateManager(storage),
  );
  await schedules.initialize();
  const activate = vi.spyOn(schedules, 'setActiveSchedule');
  vi.spyOn(degreeSheetService, 'followRecord').mockResolvedValue(false);
  vi.spyOn(reader, 'readSheet').mockReturnValue([
    ['Requirement'],
    ['WPI Residency', 'In Progress', 'None', 'CS 1102 - Design'],
  ]);
  vi.spyOn(workday, 'workdayYears').mockReturnValue(
    [2025, 2026].map(year => ({
      year,
      missing: [],
      courses: [
        scheduled({
          ...catalogCourse('CS', '1102'),
          academicYear: year,
          id: 'CS-1102-' + year,
        }),
      ],
    })),
  );
  await new DegreeImportService(storage, schedules).importFromFile(
    new File([], 'progress.xlsx'),
  );
  expect(degreeState.errorMessage).toBeNull();
  expect(activate).toHaveBeenCalledTimes(1);
  expect(schedules.getActiveSchedule()?.year).toBe(2026);
  expect(modalState.workdayImport.map(y => y.active)).toEqual([false, true]);
});
