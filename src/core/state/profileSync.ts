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
import { mergePreferences } from './mergePreferences';
import { appState } from './appState.svelte';

/** What storage holds in place of this tab's copy. */
export type StoredChange =
  | { type: 'schedule'; schedule: Schedule }
  | { type: 'deleted'; id: string }
  | { type: 'preferences'; preferences: SchedulePreferences };

/** The profile as stored; a part that could not be read is null. */
interface StoredProfile {
  schedules: Schedule[] | null;
  activeScheduleId: string | null;
}

type Adoption = 'adopted' | 'superseded' | 'failed';

const unchanged: TransactionResult = { success: true };

/**
 * Keeps storage the same as appState: writes what changed here, passes on what
 * another tab changed, and settles a write the two disagree on. It only reads
 * the state; ProfileStateManager changes it.
 */
export class ProfileSync {
  // The schedule object each id last saved (or loaded) successfully. Schedules
  // in state are replaced, never mutated, so an unchanged object needs no
  // re-save; a save writes exactly the schedules that differ from this map.
  private savedSchedules = new Map<string, Schedule>();
  private savedPreferences = appState.preferences;
  private preferencesQueued = false;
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
    /** Shows a stored change, and calls markClean with a schedule it shows. */
    private readonly takeIn: (change: StoredChange) => void,
  ) {
    this.warnBeforeUnload();
    this.storage.subscribe(change => void this.onRemoteChange(change));
  }

  /** Writes whatever differs from storage, now or when the running write ends. */
  save(): void {
    if (this.discarding) return;
    // localStorage writes do not wait for an in-flight IndexedDB save.
    if (
      appState.preferences !== this.savedPreferences &&
      !this.preferencesQueued
    ) {
      this.preferencesQueued = true;
      queueMicrotask(() => {
        this.preferencesQueued = false;
        if (!this.discarding) this.savePreferences();
      });
    }
    this.flushRequested = true;
    if (this.flushing) return;
    this.flushing = true;
    const flush = this.runFlushes();
    this.pending.add(flush);
    void flush.finally(() => this.pending.delete(flush));
  }

  hasPending(): boolean {
    return this.preferencesQueued || this.pending.size > 0;
  }

  /** `schedule`, as it is in the state, is what storage holds. */
  markClean(schedule: Schedule): void {
    this.savedSchedules.set(schedule.id, schedule);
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
      const toDelete = [...this.savedSchedules.values()].filter(
        schedule => !liveIds.has(schedule.id),
      );

      const results = await Promise.all([
        ...toSave.map(schedule => this.persist(schedule, 'save')),
        ...toDelete.map(saved => this.persist(saved, 'delete')),
      ]);
      if (activeIdResult.success) this.savedActiveId = activeId;

      // A rejected write comes back as a result, not a throw: falling through
      // here would mark the state clean while the schedule is silently gone on
      // the next reload. Stay dirty and say so instead. The localStorage
      // write (active id) fails the same way on a full quota. A
      // conflict is not a failure: it was answered above.
      const failed = [...results, activeIdResult].filter(r => !r.success);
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

  private savePreferences(): void {
    if (appState.preferences === this.savedPreferences) return;
    // The other tab may have written before its storage event reaches us.
    this.receivePreferences();
    const preferences = appState.preferences;
    const result = this.storage.savePreferences(preferences);
    if (result.success) this.savedPreferences = preferences;
    else
      showAppError(
        'Your preferences could not be saved and will be lost if you reload.',
      );
  }

  /** A remote write replaces only fields we haven't changed since the last save. */
  private receivePreferences(): void {
    const before = this.savedPreferences;
    const local = appState.preferences;
    const remote = this.loadPreferences();
    if (!remote) return;
    this.takeIn({
      type: 'preferences',
      preferences: mergePreferences(before, local, remote),
    });
  }

  loadPreferences(): SchedulePreferences | null {
    const { valid, data } = this.storage.loadPreferences();
    if (!valid || !data) return null;
    this.savedPreferences = data;
    return data;
  }

  async loadSchedules(): Promise<StoredProfile> {
    this.savedSchedules.clear();
    const result = await this.storage.loadAllSchedules();
    if (!result.valid) {
      logger.error('Could not load saved schedules:', result.error);
    }
    let schedules: Schedule[] | null = null;
    if (result.valid && result.data) {
      // Tutorial schedules aren't saved any more, but older builds left one
      // behind on every reload mid-tutorial.
      const isLeftover = (s: Schedule) => s.id.startsWith('tutorial_');
      for (const s of result.data.filter(isLeftover)) {
        void this.storage.deleteSchedule(s.id);
      }
      schedules = result.data.filter(s => !isLeftover(s));
      this.reportUnreadable(result.report);
    }
    const active = this.storage.loadActiveScheduleId();
    this.savedActiveId = active.valid ? active.data : undefined;
    return { schedules, activeScheduleId: active.valid ? active.data : null };
  }

  /**
   * Wipes every key and schedule this app stores, writes the starting state
   * `startFresh` puts in place, then reloads the page: the theme, degree record, panel widths and
   * disclosure state all live outside this class, and reloading is what makes
   * the screen match storage. Other tabs are told to reload only once the fresh
   * schedule is written, so each finds it instead of making its own, and none
   * can write a stale copy back over the cleared store.
   */
  async clear(
    startFresh: () => void,
  ): Promise<{ success: boolean; error?: string }> {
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
      this.savedPreferences = appState.preferences;
      this.savedActiveId = undefined;

      this.discarding = false;
      startFresh();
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

  /** A deletion expects the schedule to remain absent during reconciliation. */
  private async persist(
    schedule: Schedule,
    operation: 'save' | 'delete',
  ): Promise<TransactionResult> {
    const result =
      operation === 'save'
        ? await this.storage.saveSchedule({
            ...schedule,
            selectedCourses: schedule.selectedCourses.filter(
              sc => !sc.course.transient,
            ),
          })
        : await this.storage.deleteSchedule(schedule.id);
    if (result.conflict) {
      return this.resolveWriteConflict(
        schedule,
        operation === 'save' ? schedule : undefined,
        result.conflict,
      );
    }
    if (result.success) {
      if (operation === 'save') this.markClean(schedule);
      else if (this.savedSchedules.get(schedule.id) === schedule)
        this.savedSchedules.delete(schedule.id);
    }
    return result;
  }

  /** Only accept a reread while the local copy still matches the operation. */
  private async adopt(
    id: string,
    expected: () => Schedule | undefined,
  ): Promise<Adoption> {
    const stored = await this.storage.loadSchedule(id);
    if (!stored.valid) {
      logger.error('Could not reload schedule:', stored.error);
      return 'failed';
    }
    if (appState.schedules.find(s => s.id === id) !== expected())
      return 'superseded';
    stored.accept();
    if (stored.data) {
      this.takeIn({ type: 'schedule', schedule: stored.data });
    } else {
      this.savedSchedules.delete(id);
      this.takeIn({ type: 'deleted', id });
    }
    return 'adopted';
  }

  private async onRemoteChange(change: RemoteChange): Promise<void> {
    try {
      if (change.type === 'cleared') {
        this.discarding = true;
        window.location.reload();
      } else if (change.type === 'preferences') {
        this.receivePreferences();
      } else {
        const { id } = change;
        if (
          (await this.adopt(id, () => this.savedSchedules.get(id))) === 'failed'
        ) {
          showAppError('Could not load a schedule changed in another tab.');
        }
      }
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
    expected: Schedule | undefined,
    conflict: WriteConflict,
  ): Promise<TransactionResult> {
    const outcome = await this.adopt(schedule.id, () => expected);
    if (outcome === 'failed') {
      return {
        success: false,
        error: new Error('Could not read the conflicting schedule.'),
      };
    }
    if (outcome === 'superseded') {
      this.flushRequested = true;
      return unchanged;
    }
    const action = expected
      ? 'your latest change to it was not saved'
      : 'it was not deleted';
    showNotice({
      title: 'Schedule changed in another tab',
      message:
        conflict === 'deleted'
          ? `"${schedule.name}" was deleted in another tab, so your latest change to it was not saved.`
          : `"${schedule.name}" was changed in another tab, so ${action}. The newer version is shown.`,
    });
    return unchanged;
  }
}
