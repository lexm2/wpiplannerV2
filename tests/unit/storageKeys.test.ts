import { describe, it, expect } from 'vitest';
import { STORAGE_KEYS } from '../../src/utils/storageKeys';

// Every other test reaches storage through STORAGE_KEYS, so none of them would
// notice a value being edited: this is where the strings themselves are fixed.
describe('STORAGE_KEYS', () => {
  it('keeps the names that profiles saved by earlier versions are stored under', () => {
    expect(STORAGE_KEYS).toMatchObject({
      PREFERENCES: 'wpi-planner-preferences',
      USER_STATE: 'wpi-planner-user-state',
      ACTIVE_SCHEDULE_ID: 'wpi-planner-active-schedule-id',
      DEGREE_RECORD: 'wpi-planner-degree-record',
      DEGREE_CONFIG: 'wpi-planner-degree-buckets',
      DEGREE_VIEW: 'wpi-planner-degree-view',
      DISCLOSURES: 'wpi-planner-disclosures',
      CATALOG_DRIFT_TOLD: 'wpi-planner-catalog-drift-told',
      VISITED: 'wpi_visited',
      SELECTED_COURSES_EXPANDED: 'selectedCoursesExpanded',
      TAB_SYNC: 'wpi-planner-tab-sync',
      LEGACY_SCHEDULES: 'wpi-planner-schedules',
    });
  });
});
