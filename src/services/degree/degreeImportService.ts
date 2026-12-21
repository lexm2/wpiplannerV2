import type { TransactionalStorageManager } from '../../core/storage/TransactionalStorageManager';
import { readWorkdayFile, applyWorkdaySchedules } from './workdayImport';
import { degreeState } from '../../svelte/degree/degreeState.svelte';
import { degreeSheetService } from './degreeSheetService';
import { readStudentRecord, recordReadError } from './studentRecord';
import { appState } from '../../core/state/appState.svelte';
import { modalState } from '../../svelte/modals/modalState.svelte';
import type { ScheduleManagementService } from '../selection/ScheduleManagementService';
import {
  closeModal,
  openModal,
  showAppError,
  uiState,
} from '../ui/uiState.svelte';
import { workdayYears } from './workdaySchedule';

export function isWorkbook(file: File): boolean {
  return /\.xlsx$/i.test(file.name) || /spreadsheetml/i.test(file.type);
}

/**
 * Orchestrates importing, persisting, and loading the Workday "View My Academic
 * Progress" export. The UI talks only to this service; the xlsx reader + parser
 * (and the ~8KB fflate dependency) are loaded lazily on first import so they
 * never weigh down the main planner bundle.
 */
export class DegreeImportService {
  constructor(
    private readonly storage: TransactionalStorageManager,
    private readonly schedules: ScheduleManagementService,
  ) {
    storage.subscribeDegree(key => {
      if (key === 'record') this.load();
    });
  }

  /**
   * Reads a Workday export into the degree state, and the courses of the years
   * the catalog covers into a schedule. The result opens in a modal, with the
   * caveat that the sheet is filled best-effort. A failure shows on the Degree
   * page through degreeState, and in the error banner from anywhere else.
   */
  async importFromFile(file: File): Promise<void> {
    closeModal('degree-import-warning');
    const previous = degreeState.record;
    degreeState.status = 'parsing';
    degreeState.errorMessage = null;
    try {
      const record = await readWorkdayFile(file);
      const years = workdayYears(record, appState.loadedDepartments);
      const saved = this.storage.saveDegreeRecord(record);
      if (!saved.success) {
        throw new Error(
          'Could not save your degree record. ' +
            (saved.error?.message ??
              'Check your browser storage and try again.'),
        );
      }
      degreeState.record = record;
      const switched = await degreeSheetService.followRecord(previous, record);
      const openNewest =
        uiState.currentPage !== 'degree' ||
        appState.selectedCourses.length === 0;
      const results = await applyWorkdaySchedules(
        this.schedules,
        years,
        openNewest,
      );
      degreeState.status = 'ready';
      // A re-import on the Degree page that adds nothing and stays on the same
      // sheet shows there.
      if (
        !previous ||
        switched ||
        uiState.currentPage !== 'degree' ||
        results.some(y => y.added)
      ) {
        modalState.workdayImport = results;
        openModal('degree-import-warning');
      }
    } catch (error) {
      degreeState.status = 'error';
      degreeState.errorMessage =
        error instanceof Error
          ? error.message
          : 'Failed to read the file. Make sure it is an .xlsx export.';
      if (uiState.currentPage !== 'degree')
        showAppError(`Import failed: ${degreeState.errorMessage}`);
    }
  }

  /** Reading an incompatible or damaged record must never delete it. */
  load(): void {
    const { data, valid } = this.storage.loadDegreeRecord();
    const record = valid ? readStudentRecord(data) : null;
    const unreadable = !valid || (data !== null && !record);
    degreeState.record = record;
    degreeState.errorMessage = unreadable ? recordReadError(data) : null;
    degreeState.status = unreadable ? 'error' : record ? 'ready' : 'empty';
  }

  clear(): void {
    degreeSheetService.forgetRecord();
    degreeState.record = null;
    degreeState.status = 'empty';
    degreeState.errorMessage = null;
    this.storage.saveDegreeRecord(null);
  }
}
