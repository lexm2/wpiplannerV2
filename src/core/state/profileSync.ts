import { showAppError } from '../../services/ui/uiState.svelte';
import { showNotice } from '../../svelte/modals/modalState.svelte';
import type { Schedule, SchedulePreferences } from '../../types/schedule';
import { errorMessage } from '../../utils/errorMessage';
import { logger } from '../../utils/logger';
import type {
  LoadReport,
  WriteConflict,
} from '../storage/IndexedDBStorageManager';
import type {
  RemoteChange,
  TransactionalStorageManager,
  TransactionResult,
} from '../storage/TransactionalStorageManager';
import { appState } from './appState.svelte';

/** What taking in a stored or remote change needs of the state's owner. */
export interface ProfileSyncHost {
  /** The schedule pointed at the live catalog. */
  resolve(schedule: Schedule): Schedule;
  activateFirstSchedule(source: string): void;
  /** Creates and activates the empty schedule a planner with none begins with. */
  startFresh(): void;
  seedUndoBaseline(): void;
}

const unchanged: TransactionResult = { success: true };

/**
 * Keeps appState and storage the same: writes what changed here, takes in what
 * another tab changed, and settles a write the two disagree on.
 */
export class ProfileSync {
  // The schedule object each id last saved (or loaded) successfully. Schedules
  // in state are replaced, never mutated, so an unchanged object needs no
  // re-save; a save writes exactly the schedules that differ from this map.
  private savedSchedules = new Map<string, Schedule>();
  private savedPreferences: SchedulePreferences | null = null;
  private savedActiveId: string | null | undefined;
  private pending = new Set<Promise<void>>();
  // At most one flush runs at a time. A save() that lands while it does only
  // marks the state dirty again, so a burst of edits costs one write per
  // dirty schedule plus one trailing write, not one write per edit.
  private flushing = false;
  private flushRequested = false;
  // Set while all data is being cleared, here or in another tab: whatever is
  // pending is moot and must not be written, and the leave-page prompt would
  // only nag.
  private discarding = false;

  constructor(
    private readonly storage: TransactionalStorageManager,
    private readonly host: ProfileSyncHost,
  ) {
    this.warnBeforeUnload();
    this.storage.subscribe(change => void this.onRemoteChange(change));
  }

  /** Writes whatever differs from storage, now or when the running write ends. */
  save(): void {
    if (this.discarding) return;
    this.flushRequested = true;
    if (this.flushing) return;
    this.flushing = true;
    const flush = this.runFlushes();
    this.pending.add(flush);
    void flush.finally(() => this.pending.delete(flush));
  }

  hasPending(): boolean {
    return this.pending.size > 0;
  }

  /**
   * `to` replaces `from` in the state without being an edit (it only points at
   * the live catalog), so a schedule that was clean stays clean.
   */
  carryClean(from: Schedule, to: Schedule): void {
    if (this.savedSchedules.get(from.id) === from) {
      this.savedSchedules.set(from.id, to);
    }
  }

  private warnBeforeUnload(): void {
    if (typeof window === 'undefined') return;

    window.addEventListener('beforeunload', (e: BeforeUnloadEvent) => {
      // Only while leaving now would lose a change still being written.
      if (this.hasPending() && !this.discarding) {
        // Calling preventDefault() triggers the browser's "leave site?" prompt.
        e.preventDefault();
      }
    });
  }

  private async runFlushes(): Promise<void> {
    try {
      while (this.flushRequested && !this.discarding) {
        this.flushRequested = false;
        await this.flushOnce();
      }
    } finally {
      this.flushing = false;
    }
  }

  private async flushOnce(): Promise<void> {
    try {
      // Each write is skipped unless its data changed, so a tab that edits
      // one schedule never rewrites (and so never overwrites) the others.
      const activeId = appState.activeScheduleId;
      const activeIdResult =
        activeId === this.savedActiveId
          ? unchanged
          : this.storage.saveActiveScheduleId(activeId);

      const liveSchedules = appState.schedules;
      const toSave = liveSchedules.filter(
        schedule => this.savedSchedules.get(schedule.id) !== schedule,
      );
      // Saved before, absent now: removed by a delete, or by undoing/redoing
      // past the schedule's creation. Storage must lose it too, or a reload
      // brings it back.
      const liveIds = new Set(liveSchedules.map(s => s.id));
      const toDelete = [...this.savedSchedules.entries()].filter(
        ([id]) => !liveIds.has(id),
      );

      const writes = toSave.map(schedule =>
        this.storage.saveSchedule({
          ...schedule,
          selectedCourses: schedule.selectedCourses.filter(
            sc => !sc.course.transient,
          ),
        }),
      );
      const deletes = toDelete.map(([id]) => this.storage.deleteSchedule(id));
      const [results, deleteResults] = await Promise.all([
        Promise.all(writes),
        Promise.all(deletes),
      ]);
      const conflicts: { schedule: Schedule; conflict: WriteConflict }[] = [];
      results.forEach((result, i) => {
        if (result.success) {
          this.savedSchedules.set(toSave[i].id, toSave[i]);
        } else if (result.conflict) {
          conflicts.push({ schedule: toSave[i], conflict: result.conflict });
        }
      });
      deleteResults.forEach((result, i) => {
        const [id, savedCopy] = toDelete[i];
        if (result.success && this.savedSchedules.get(id) === savedCopy) {
          this.savedSchedules.delete(id);
        }
      });
      if (activeIdResult.success) this.savedActiveId = activeId;

      const preferences = appState.preferences;
      const preferencesResult =
        preferences === this.savedPreferences
          ? unchanged
          : this.storage.savePreferences(preferences);
      if (preferencesResult.success) this.savedPreferences = preferences;

      for (const { schedule, conflict } of conflicts) {
        await this.resolveWriteConflict(schedule, conflict);
      }

      // A rejected write comes back as a result, not a throw: falling through
      // here would mark the state clean while the schedule is silently gone on
      // the next reload. Stay dirty and say so instead. The localStorage
      // writes (active id, preferences) fail the same way on a full quota. A
      // conflict is not a failure: it was answered above.
      const failed = [
        ...results.filter(r => !r.conflict),
        ...deleteResults,
        activeIdResult,
        preferencesResult,
      ].filter(r => !r.success);
      if (failed.length > 0) {
        logger.error(
          `Save failed for ${failed.length} write(s):`,
          failed.map(f => f.error),
        );
        showAppError(
          'Your latest change could not be saved and will be lost if you reload.',
        );
        return;
      }
    } catch (error) {
      logger.error('Save failed:', error);
    }
  }

  /**
   * Reads everything stored into the state. False when that failed; what
   * storage held may then be missing from the state.
   */
  async load(): Promise<boolean> {
    try {
      this.savedSchedules.clear();

      const preferencesResult = this.storage.loadPreferences();
      if (preferencesResult.valid && preferencesResult.data) {
        appState.preferences = preferencesResult.data;
        this.savedPreferences = appState.preferences;
      }

      const schedulesResult = await this.storage.loadAllSchedules();
      if (!schedulesResult.valid) {
        logger.error('Could not load saved schedules:', schedulesResult.error);
      }

      if (schedulesResult.valid && schedulesResult.data) {
        // Tutorial schedules aren't saved any more, but older builds left one
        // behind on every reload mid-tutorial.
        for (const s of schedulesResult.data) {
          if (s.id.startsWith('tutorial_')) {
            void this.storage.deleteSchedule(s.id);
          }
        }
        appState.schedules = schedulesResult.data
          .filter(s => !s.id.startsWith('tutorial_'))
          .map(s => this.host.resolve(s));
        // As loaded, every schedule is what storage holds: only an edit makes
        // one dirty, so this tab's first save writes just what it changed.
        for (const schedule of appState.schedules) {
          this.savedSchedules.set(schedule.id, schedule);
        }
        this.reportUnreadable(schedulesResult.report);
      }

      // The saved id can name a schedule that was not loaded back, like a
      // tutorial schedule from an older build. Fall back to the first real one.
      const activeIdResult = this.storage.loadActiveScheduleId();
      const savedId = activeIdResult.valid ? activeIdResult.data : null;
      this.savedActiveId = activeIdResult.valid ? savedId : undefined;
      appState.activeScheduleId = appState.schedules.some(s => s.id === savedId)
        ? savedId
        : (appState.schedules[0]?.id ?? null);

      return true;
    } catch (error) {
      logger.error('Load failed:', error);
      return false;
    }
  }

  /**
   * Wipes every key and schedule this app stores, writes the fresh starting
   * schedule, then reloads the page: the theme, degree record, panel widths and
   * disclosure state all live outside this class, and reloading is what makes
   * the screen match storage. Other tabs are told to reload only once the fresh
   * schedule is written, so each finds it instead of making its own, and none
   * can write a stale copy back over the cleared store.
   */
  async clear(): Promise<{ success: boolean; error?: string }> {
    // Whatever is still being written is moot, and must not land after the
    // clear and bring the data back.
    this.discarding = true;
    try {
      await Promise.allSettled([...this.pending]);
      const result = await this.storage.clearAllDataComplete();
      if (!result.success) {
        this.discarding = false;
        return {
          success: false,
          error: result.error?.message || 'Failed to clear storage',
        };
      }

      this.savedSchedules.clear();
      this.savedPreferences = null;
      this.savedActiveId = undefined;
      appState.schedules = [];
      appState.activeScheduleId = null;
      appState.preferences = { theme: 'wpi-dark', bookmarkedCourseIds: [] };

      this.discarding = false;
      this.host.startFresh();
      await Promise.allSettled([...this.pending]);

      this.discarding = true;
      this.storage.announceCleared();
      window.location.reload();
      return { success: true };
    } catch (error) {
      this.discarding = false;
      return {
        success: false,
        error: `Failed to clear data: ${errorMessage(error)}`,
      };
    }
  }

  /** One notice for rows the load had to leave out. */
  private reportUnreadable(report: LoadReport): void {
    const lines: string[] = [];
    if (report.unreadable > 0) {
      lines.push(
        `${report.unreadable} saved schedule${report.unreadable === 1 ? '' : 's'} could not be read and ${report.unreadable === 1 ? 'was' : 'were'} skipped.`,
      );
    }
    if (report.newerVersion > 0) {
      lines.push(
        `${report.newerVersion} saved schedule${report.newerVersion === 1 ? ' was' : 's were'} written by a newer version of the planner and ${report.newerVersion === 1 ? 'was' : 'were'} skipped.`,
      );
    }
    if (report.dropped > 0) {
      lines.push(
        `${report.dropped} course${report.dropped === 1 ? '' : 's'} or event${report.dropped === 1 ? '' : 's'} inside your schedules could not be read and ${report.dropped === 1 ? 'was' : 'were'} left out.`,
      );
    }
    if (lines.length === 0) return;
    lines.push('Nothing was deleted from storage.');
    showNotice({
      title: 'Some saved data could not be loaded',
      message: lines.join('\n'),
    });
  }

  /** Re-reads one schedule another tab changed and shows that copy. */
  private async adoptStoredSchedule(id: string): Promise<void> {
    const loaded = await this.storage.loadSchedule(id);
    if (!loaded.valid) return;
    if (!loaded.data) {
      this.dropScheduleLocally(id);
      return;
    }
    const resolved = this.host.resolve(loaded.data);
    const known = appState.schedules.some(s => s.id === id);
    appState.schedules = known
      ? appState.schedules.map(s => (s.id === id ? resolved : s))
      : [...appState.schedules, resolved];
    this.savedSchedules.set(id, resolved);

    if (id === appState.activeScheduleId) {
      appState.activation = { source: 'remote' };
    }
  }

  /** Removes a schedule that is gone from storage, without writing anything. */
  private dropScheduleLocally(id: string): void {
    this.savedSchedules.delete(id);
    if (!appState.schedules.some(s => s.id === id)) return;

    appState.schedules = appState.schedules.filter(s => s.id !== id);
    if (id !== appState.activeScheduleId) return;

    if (appState.schedules.length > 0) {
      this.host.activateFirstSchedule('remote');
    } else {
      // The other tab deleted the last one (or cleared everything).
      this.host.startFresh();
    }
  }

  private async onRemoteChange(change: RemoteChange): Promise<void> {
    try {
      if (change.type === 'cleared') {
        this.discarding = true;
        window.location.reload();
      } else if (change.type === 'preferences') {
        const loaded = this.storage.loadPreferences();
        if (loaded.valid) {
          appState.preferences = loaded.data;
          this.savedPreferences = loaded.data;
        }
      } else if (change.type === 'deleted') {
        this.dropScheduleLocally(change.id);
      } else {
        await this.adoptStoredSchedule(change.id);
      }
      this.host.seedUndoBaseline();
    } catch (error) {
      logger.error('Could not apply a change from another tab:', error);
    }
  }

  /**
   * A write was refused because another tab changed or deleted the schedule
   * meanwhile. The other tab's version stays; the student is told that this
   * tab's latest edit to it did not make it.
   */
  private async resolveWriteConflict(
    schedule: Schedule,
    conflict: WriteConflict,
  ): Promise<void> {
    if (conflict === 'deleted') {
      this.dropScheduleLocally(schedule.id);
    } else {
      await this.adoptStoredSchedule(schedule.id);
    }
    this.host.seedUndoBaseline();
    showNotice({
      title: 'Schedule changed in another tab',
      message:
        conflict === 'deleted'
          ? `"${schedule.name}" was deleted in another tab, so your latest change to it was not saved.`
          : `"${schedule.name}" was changed in another tab, so your latest change to it was not saved. The newer version is shown.`,
    });
  }
}
