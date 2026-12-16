import type { TransactionalStorageManager } from '../../core/storage/TransactionalStorageManager';
import { DEGREE_SCHEMA_VERSION, type StudentRecord } from '../../types/degree';
import { degreeState } from '../../svelte/degree/degreeState.svelte';
import { degreeSheetService } from './degreeSheetService';
import { logger } from '../../utils/logger';
import { appState } from '../../core/state/appState.svelte';
import { modalState } from '../../svelte/modals/modalState.svelte';
import { yearLabel } from '../../utils/yearLabel';
import type { ScheduleManagementService } from '../selection/ScheduleManagementService';
import {
  closeModal,
  openModal,
  showAppError,
  uiState,
} from '../ui/uiState.svelte';
import { isCourseCode } from './catalogLookup';
import { unpicked, workdayYears } from './workdaySchedule';

/** What an import did with one academic year's courses. */
export interface WorkdayScheduleResult {
  year: number;
  /** The schedule the courses are in; null when there were none to put in one. */
  name: string | null;
  isNew: boolean;
  active: boolean;
  added: number;
  /** Of those added, the ones that still need their sections chosen. */
  unpicked: string[];
  /** Codes the year's catalog doesn't have. */
  missing: string[];
}

export function isWorkbook(file: File): boolean {
  return /\.xlsx$/i.test(file.name) || /spreadsheetml/i.test(file.type);
}

/**
 * Lightweight structural guard for a persisted record. The stored blob is our
 * own output, so a shape + version check is enough to reject stale or
 * incompatible data on load.
 */
export function isValidStudentRecord(data: unknown): data is StudentRecord {
  if (!data || typeof data !== 'object') return false;
  const r = data as Record<string, unknown>;
  return (
    r.schemaVersion === DEGREE_SCHEMA_VERSION &&
    typeof r.major === 'string' &&
    typeof r.degree === 'string' &&
    Array.isArray(r.requirements) &&
    Array.isArray(r.courses)
  );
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
  ) {}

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
      const [{ readSheet }, { parseAcademicProgress }] = await Promise.all([
        import('./xlsxReader'),
        import('./academicProgressParser'),
      ]);

      const buf = await file.arrayBuffer();
      const rows = readSheet(buf);
      const record = parseAcademicProgress(rows);

      if (!record.requirements.length) {
        throw new Error(
          'No degree requirements found - is this a "View My Academic Progress" export?',
        );
      }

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
      const results = await this.addToSchedules(record);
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

  /**
   * One schedule a year, reused by the next import. The newest is opened, as
   * after any schedule import, unless that would take the student's own
   * courses off the sheet they are looking at.
   */
  private async addToSchedules(
    record: StudentRecord,
  ): Promise<WorkdayScheduleResult[]> {
    const open =
      uiState.currentPage !== 'degree' || appState.selectedCourses.length === 0;
    const results: WorkdayScheduleResult[] = [];
    const failures: string[] = [];
    const years = workdayYears(record, appState.loadedDepartments);
    for (const { year, courses, missing } of years) {
      const result: WorkdayScheduleResult = {
        year,
        name: null,
        isNew: false,
        active: false,
        added: 0,
        unpicked: [],
        missing,
      };
      results.push(result);
      if (!courses.length) continue;
      const saved = await this.schedules.addCoursesToNamed(
        `Workday ${yearLabel(year)}`,
        year,
        courses,
      );
      if (!saved.success || !saved.schedule) {
        failures.push(
          `Could not add courses to the ${yearLabel(year)} schedule: ${saved.error ?? 'unknown error'}.`,
        );
        continue;
      }
      const { schedule, added } = saved;
      if (open && appState.activeSchedule?.id !== schedule.id) {
        const activated = await this.schedules.setActiveSchedule(schedule.id);
        if (!activated.success) {
          failures.push(
            `Could not open "${schedule.name}": ${activated.error ?? 'unknown error'}.`,
          );
        }
      }
      result.name = schedule.name;
      result.isNew = saved.isNew;
      result.active = appState.activeSchedule?.id === schedule.id;
      result.added = added.length;
      result.unpicked = unpicked(added);
    }
    if (failures.length) {
      throw new Error(`Your degree record was saved. ${failures.join(' ')}`);
    }
    return results;
  }

  /** Rehydrate a previously-imported record at startup; validates the schema. */
  load(): void {
    const result = this.storage.loadDegreeRecord();
    if (!result.valid || !result.data) return;
    if (isValidStudentRecord(result.data)) {
      // Records saved before the parser skipped lines that name no course
      // still hold them.
      degreeState.record = {
        ...result.data,
        courses: result.data.courses.filter(c => isCourseCode(c.code)),
      };
      degreeState.status = 'ready';
    } else {
      // Stale/incompatible schema - drop it rather than crash.
      logger.warn('Discarding incompatible stored degree record');
      this.storage.saveDegreeRecord(null);
    }
  }

  clear(): void {
    degreeSheetService.forgetRecord();
    degreeState.record = null;
    degreeState.status = 'empty';
    degreeState.errorMessage = null;
    this.storage.saveDegreeRecord(null);
  }
}
