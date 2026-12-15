import type { TransactionalStorageManager } from '../../core/storage/TransactionalStorageManager';
import { DEGREE_SCHEMA_VERSION, type StudentRecord } from '../../types/degree';
import { degreeState } from '../../svelte/degree/degreeState.svelte';
import { degreeSheetService } from './degreeSheetService';
import { logger } from '../../utils/logger';
import { openModal } from '../ui/uiState.svelte';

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
    Array.isArray(r.courses) &&
    typeof r.credits === 'object' &&
    r.credits !== null
  );
}

/**
 * Orchestrates importing, persisting, and loading the Workday "View My Academic
 * Progress" export. The UI talks only to this service; the xlsx reader + parser
 * (and the ~8KB fflate dependency) are loaded lazily on first import so they
 * never weigh down the main planner bundle.
 */
export class DegreeImportService {
  constructor(private readonly storage: TransactionalStorageManager) {}

  /**
   * Reads a Workday export into the degree state. The placement is
   * best-effort, so the first import opens the caveat before the student reads
   * anything into the result. A failure shows through degreeState.
   */
  async importFromFile(file: File): Promise<void> {
    const first = degreeState.record === null;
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

      degreeState.record = record;
      degreeState.status = 'ready';
      this.storage.saveDegreeRecord(record);
      if (first) openModal('degree-import-warning');
    } catch (error) {
      degreeState.status = 'error';
      degreeState.errorMessage =
        error instanceof Error
          ? error.message
          : 'Failed to read the file. Make sure it is an .xlsx export.';
    }
  }

  /** Rehydrate a previously-imported record at startup; validates the schema. */
  load(): void {
    const result = this.storage.loadDegreeRecord();
    if (!result.valid || !result.data) return;
    if (isValidStudentRecord(result.data)) {
      degreeState.record = result.data;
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
