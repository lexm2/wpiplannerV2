/**
 * Hybrid storage layer with IndexedDB for schedules and localStorage for preferences
 */
import { Schedule, SchedulePreferences } from '../../types/schedule';
import {
  IndexedDBStorageManager,
  type LoadReport,
  type WriteConflict,
} from './IndexedDBStorageManager';
import { CrossTabChannel } from './CrossTabChannel';
import { validateStoredPreferences } from './storageValidation';
import { PANEL_WIDTHS } from '../../svelte/panelWidths';
import { setReplacer, setReviver } from '../../utils/jsonSerializer';
import { STORAGE_KEYS } from '../../utils/storageKeys';
import type { DegreeSheetConfig, StudentRecord } from '../../types/degree';
import { logger } from '../../utils/logger';
import { errorMessage } from '../../utils/errorMessage';

export interface TransactionResult {
  success: boolean;
  error?: Error;
  /** Set when a schedule write was refused because another tab changed it. */
  conflict?: WriteConflict;
}

/** A change another tab made to shared storage. */
export type RemoteChange =
  | { type: 'schedule'; id: string }
  | { type: 'deleted'; id: string }
  | { type: 'preferences' }
  | { type: 'cleared' };

/** Tutorial schedules are scratch copies; no other tab needs to hear of them. */
const isTutorialId = (id: string): boolean => id.startsWith('tutorial_');

export class TransactionalStorageManager {
  /** Shared registry; see utils/storageKeys.ts. */
  private static readonly STORAGE_KEYS = STORAGE_KEYS;

  private indexedDBStorage: IndexedDBStorageManager;
  private channel = new CrossTabChannel();

  constructor() {
    this.indexedDBStorage = new IndexedDBStorageManager();
  }

  /**
   * Calls `listener` when another tab changes shared storage: a schedule
   * written or deleted, preferences changed, or everything cleared. Never for
   * this tab's own writes.
   */
  subscribe(listener: (change: RemoteChange) => void): () => void {
    const stopChannel = this.channel.subscribe(message => {
      if (message.type === 'cleared') listener({ type: 'cleared' });
      else if (!isTutorialId(message.id)) listener(message);
    });
    // Preferences live in localStorage, which already tells other tabs.
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === TransactionalStorageManager.STORAGE_KEYS.PREFERENCES &&
        event.newValue
      ) {
        listener({ type: 'preferences' });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      stopChannel();
      window.removeEventListener('storage', onStorage);
    };
  }

  /** Calls `listener` when another tab changes what the Degree page stores. */
  subscribeDegree(listener: (key: 'record' | 'config') => void): void {
    window.addEventListener('storage', ({ key }) => {
      if (key === STORAGE_KEYS.DEGREE_RECORD) listener('record');
      else if (key === STORAGE_KEYS.DEGREE_CONFIG) listener('config');
    });
  }

  /**
   * Tells other tabs everything was cleared. Separate from clearAllDataComplete
   * so the caller can send it once the fresh state has been written: a tab that
   * reloads on hearing it must find that state, not an empty store.
   */
  announceCleared(): void {
    this.channel.post({ type: 'cleared' });
  }

  async saveSchedule(schedule: Schedule): Promise<TransactionResult> {
    // Scratch: a reload mid-tutorial should find no trace of it.
    if (isTutorialId(schedule.id)) {
      return { success: true };
    }
    const result = await this.indexedDBStorage.saveSchedule(schedule);
    if (result.success) {
      this.channel.post({ type: 'schedule', id: schedule.id });
    }
    return {
      success: result.success,
      error: result.error ? new Error(result.error) : undefined,
      conflict: result.conflict,
    };
  }

  async loadAllSchedules(): Promise<{
    data: Schedule[] | null;
    valid: boolean;
    error?: string;
    report: LoadReport;
  }> {
    const result = await this.indexedDBStorage.loadAllSchedules();
    return {
      data: result.data ?? [],
      valid: result.success,
      error: result.error,
      report: result.report,
    };
  }

  /**
   * One schedule re-read from storage; a valid null means it is gone. Until `accept` is called this tab counts as not having seen
   * it, so its own write over it is still refused as a conflict.
   */
  async loadSchedule(scheduleId: string): Promise<{
    data: Schedule | null;
    valid: boolean;
    error?: string;
    accept: () => void;
  }> {
    const result = await this.indexedDBStorage.loadSchedule(scheduleId);
    return {
      data: result.data?.schedule ?? null,
      valid: result.success,
      error: result.error,
      accept: () => result.data?.accept(),
    };
  }

  async deleteSchedule(scheduleId: string): Promise<TransactionResult> {
    const result = await this.indexedDBStorage.deleteSchedule(scheduleId);
    if (result.success && !isTutorialId(scheduleId)) {
      this.channel.post({ type: 'deleted', id: scheduleId });
    }
    return {
      success: result.success,
      error: result.error ? new Error(result.error) : undefined,
      conflict: result.conflict,
    };
  }

  savePreferences(preferences: SchedulePreferences): TransactionResult {
    return this.executeSyncTransaction(() => {
      const serializedPreferences = JSON.stringify(preferences, this.replacer);
      localStorage.setItem(
        TransactionalStorageManager.STORAGE_KEYS.PREFERENCES,
        serializedPreferences,
      );
    });
  }

  loadPreferences(): {
    data: SchedulePreferences;
    valid: boolean;
    error?: string;
  } {
    const result = this.safeLoad<unknown>(
      TransactionalStorageManager.STORAGE_KEYS.PREFERENCES,
      null,
      'preferences',
    );
    // Absent is fine (defaults); present but not an object is as unusable as
    // unparseable, and a field of the wrong type is dropped, not trusted.
    const validated =
      result.data === null ? null : validateStoredPreferences(result.data);
    if (result.valid && result.data !== null && validated === null) {
      logger.warn('Stored preferences are not an object; using defaults');
    }

    return {
      data: validated ?? this.getDefaultPreferences(),
      valid: result.valid,
      error: result.error,
    };
  }

  saveActiveScheduleId(scheduleId: string | null): TransactionResult {
    // Left in place, the saved id still names what a reload should come back to.
    if (scheduleId && isTutorialId(scheduleId)) {
      return { success: true };
    }
    return this.executeSyncTransaction(() => {
      if (scheduleId) {
        localStorage.setItem(
          TransactionalStorageManager.STORAGE_KEYS.ACTIVE_SCHEDULE_ID,
          scheduleId,
        );
      } else {
        localStorage.removeItem(
          TransactionalStorageManager.STORAGE_KEYS.ACTIVE_SCHEDULE_ID,
        );
      }
    });
  }

  loadActiveScheduleId(): {
    data: string | null;
    valid: boolean;
    error?: string;
  } {
    try {
      const saved = localStorage.getItem(
        TransactionalStorageManager.STORAGE_KEYS.ACTIVE_SCHEDULE_ID,
      );
      return {
        data: (saved?.length ?? 0) > 0 ? saved : null,
        valid: true,
      };
    } catch (error) {
      return {
        data: null,
        valid: false,
        error: `Failed to load active schedule ID: ${errorMessage(error)}`,
      };
    }
  }

  /** Persist the imported degree record (a small single blob) to localStorage. */
  saveDegreeRecord(record: StudentRecord | null): TransactionResult {
    return this.executeSyncTransaction(() => {
      if (record) {
        localStorage.setItem(
          TransactionalStorageManager.STORAGE_KEYS.DEGREE_RECORD,
          JSON.stringify(record, this.replacer),
        );
      } else {
        localStorage.removeItem(
          TransactionalStorageManager.STORAGE_KEYS.DEGREE_RECORD,
        );
      }
    });
  }

  /** Load the raw persisted degree record. Caller validates the schema. */
  loadDegreeRecord(): {
    data: StudentRecord | null;
    valid: boolean;
    error?: string;
  } {
    return this.safeLoad<StudentRecord | null>(
      TransactionalStorageManager.STORAGE_KEYS.DEGREE_RECORD,
      null,
      'degree record',
    );
  }

  /** Persist the degree page's config (chosen sheet + course placements). */
  saveDegreeConfig(config: DegreeSheetConfig | null): TransactionResult {
    return this.executeSyncTransaction(() => {
      if (config) {
        localStorage.setItem(
          TransactionalStorageManager.STORAGE_KEYS.DEGREE_CONFIG,
          JSON.stringify(config, this.replacer),
        );
      } else {
        localStorage.removeItem(
          TransactionalStorageManager.STORAGE_KEYS.DEGREE_CONFIG,
        );
      }
    });
  }

  /** Load the raw persisted degree config. Caller validates the schema. */
  loadDegreeConfig(): {
    data: DegreeSheetConfig | null;
    valid: boolean;
    error?: string;
  } {
    return this.safeLoad<DegreeSheetConfig | null>(
      TransactionalStorageManager.STORAGE_KEYS.DEGREE_CONFIG,
      null,
      'degree config',
    );
  }

  clearAllData(): TransactionResult {
    return this.executeSyncTransaction(() => {
      Object.values(TransactionalStorageManager.STORAGE_KEYS).forEach(key => {
        localStorage.removeItem(key);
      });
      // Panel widths keep their own keys (see panelWidths.ts).
      for (const { storageKey } of Object.values(PANEL_WIDTHS)) {
        localStorage.removeItem(storageKey);
      }
    });
  }

  async clearAllDataComplete(): Promise<TransactionResult> {
    try {
      const cleared = await this.indexedDBStorage.clearAllSchedules();
      if (!cleared.success) {
        return {
          success: false,
          error: new Error(cleared.error),
        };
      }
      return this.clearAllData();
    } catch (error) {
      return {
        success: false,
        error: error as Error,
      };
    }
  }

  /**
   * Runs one localStorage write. Each operation is a single setItem or
   * removeItem, which either applies or throws having written nothing (a full
   * quota, say), so there is nothing to roll back.
   */
  private executeSyncTransaction(operation: () => void): TransactionResult {
    try {
      operation();
      return { success: true };
    } catch (error) {
      logger.warn('localStorage write failed:', error);
      return { success: false, error: error as Error };
    }
  }

  private safeLoad<T>(
    key: string,
    defaultValue: T,
    dataType: string,
  ): { data: T | null; valid: boolean; error?: string } {
    try {
      const stored = localStorage.getItem(key);
      if (!stored) {
        return { data: defaultValue, valid: true };
      }

      // T is the caller's expectation for this key; a mismatch surfaces as a
      // validation failure downstream.
      const parsed = JSON.parse(stored, this.reviver) as T;
      return { data: parsed, valid: true };
    } catch (error) {
      logger.warn(`Failed to load ${dataType}:`, error);
      return {
        data: defaultValue,
        valid: false,
        error: `Failed to load ${dataType}: ${errorMessage(error)}`,
      };
    }
  }

  private readonly replacer = setReplacer;
  private readonly reviver = setReviver;

  private getDefaultPreferences(): SchedulePreferences {
    return {
      theme: 'wpi-dark',
      bookmarkedCourseIds: [],
    };
  }
}
