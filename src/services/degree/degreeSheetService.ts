import type { ProfileStateManager } from '../../core/state/ProfileStateManager';
import type { TransactionalStorageManager } from '../../core/storage/TransactionalStorageManager';
import type { DegreeSheetConfig } from '../../types/degree';
import {
  DEGREE_SHEET_CONFIG_VERSION,
  WORKDAY_SHEET_ID,
} from '../../types/degree';
import { degreeState } from '../../svelte/degree/degreeState.svelte';
import { logger } from '../../utils/logger';
import { RAIL } from './sheet/fillSheet';
import { applyMove, withoutPin } from './sheet/placement';
import { bestEmptySlot } from './sheet/sectionSlots';
import { trackingSheetService } from './trackingSheetService';

/**
 * Owns what the student decided on the Degree page: which tracking sheet they
 * use and where they put each course on it. The UI talks only to this
 * service, which mutates degreeState and writes through to localStorage on
 * every change. The config is kept apart from the imported StudentRecord so a
 * re-import replaces the transcript without discarding the student's work.
 *
 * It also fetches the sheet index and the chosen sheet, since which of those
 * is needed follows from the same choice.
 */
class DegreeSheetService {
  private storage: TransactionalStorageManager | null = null;

  private profile: ProfileStateManager | null = null;

  /** The sheet id a download is running for, or the last one that failed. */
  private loadingSheetId: string | null = null;
  private failedSheetId: string | null = null;

  /**
   * Pins join the schedules' undo history: Undo steps back through both in
   * the order they were made, instead of reaching past a placement to the last
   * schedule edit.
   */
  init(
    storage: TransactionalStorageManager,
    profile: ProfileStateManager,
  ): void {
    this.storage = storage;
    this.profile = profile;
    profile.registerUndoSlice({
      capture: () => degreeState.config.pins,
      restore: value =>
        this.update(
          c => ({ ...c, pins: value as DegreeSheetConfig['pins'] }),
          false,
        ),
    });
  }

  /**
   * Rehydrate the persisted config at startup. A config from the bucket page
   * is dropped: it placed courses into Workday requirements that are not on a
   * sheet, so those courses simply wait on the rail again.
   */
  load(): void {
    if (!this.storage) return;
    const result = this.storage.loadDegreeConfig();
    if (!result.valid || !result.data) return;
    if (isValidConfig(result.data)) {
      degreeState.config = result.data;
    } else {
      logger.warn('Discarding the stored degree config from the bucket page');
      this.storage.saveDegreeConfig(null);
    }
  }

  /**
   * Fetch what the page needs: the index whenever the page is in use, and the
   * chosen sheet once the choice names one. Safe to call on every change; it
   * does nothing for what is loaded, loading, or has failed (see {@link retry}).
   */
  ensureLoaded(pageInUse: boolean): void {
    if (pageInUse && degreeState.indexStatus === 'idle') void this.loadIndex();

    const choice = degreeState.choice;
    if (choice.kind !== 'sheet') return;
    const id = choice.id;
    if (degreeState.sheet?.id === id) return;
    if (this.loadingSheetId === id || this.failedSheetId === id) return;
    void this.loadSheet(id);
  }

  /** Try again after a failed download. */
  retry(): void {
    this.failedSheetId = null;
    if (degreeState.indexStatus === 'error') degreeState.indexStatus = 'idle';
    degreeState.sheetStatus = 'idle';
    degreeState.sheetError = null;
    this.ensureLoaded(true);
  }

  private async loadIndex(): Promise<void> {
    degreeState.indexStatus = 'loading';
    degreeState.indexError = null;
    try {
      degreeState.index = await trackingSheetService.index();
      degreeState.indexStatus = 'ready';
    } catch (error) {
      logger.warn('Could not load the tracking sheet index', error);
      degreeState.indexStatus = 'error';
      degreeState.indexError = "WPI's tracking sheets could not be loaded.";
    }
  }

  private async loadSheet(id: string): Promise<void> {
    this.loadingSheetId = id;
    degreeState.sheetStatus = 'loading';
    degreeState.sheetError = null;
    try {
      const sheet = await trackingSheetService.sheet(id);
      // The student may have chosen another sheet while this one downloaded.
      if (this.loadingSheetId === id) {
        degreeState.sheet = sheet;
        degreeState.sheetStatus = 'ready';
      }
    } catch (error) {
      logger.warn(`Could not load tracking sheet ${id}`, error);
      if (this.loadingSheetId === id) {
        this.failedSheetId = id;
        degreeState.sheetStatus = 'error';
        degreeState.sheetError = 'That tracking sheet could not be loaded.';
      }
    } finally {
      if (this.loadingSheetId === id) this.loadingSheetId = null;
    }
  }

  /** Use this sheet, or null to go back to picking one from the Workday record. */
  selectSheet(id: string | null): void {
    this.update(c => ({ ...c, sheetId: id }), false);
  }

  /**
   * Put an entry in a slot, or back on the rail, swapping with whatever sits
   * in the slot. `from` is the slot it sits in now, null while on the rail.
   */
  move(entryKey: string, from: string | null, to: string): void {
    const entry = degreeState.entryByKey.get(entryKey);
    const sheet = degreeState.activeSheet;
    if (!entry || !sheet) return;
    const occupant =
      to === RAIL ? null : (degreeState.fill?.placed[to]?.entry ?? null);
    this.updatePins(sheet.id, pins =>
      applyMove(pins, { entry, from, to, occupant }),
    );
  }

  /** The slot an entry sits in now, or null while it is on the rail. */
  slotOf(entryKey: string): string | null {
    const placed = degreeState.fill?.placed ?? {};
    return (
      Object.keys(placed).find(key => placed[key].entry.key === entryKey) ??
      null
    );
  }

  /**
   * Put an entry in its best empty slot of a section (see bestEmptySlot).
   * Returns the slot it took, or null if the section is full.
   */
  placeInSection(entryKey: string, sectionId: string): string | null {
    const entry = degreeState.entryByKey.get(entryKey);
    const fill = degreeState.fill;
    const slots = degreeState.slotRefs?.get(sectionId);
    if (!entry || !fill || !slots) return null;
    const target = bestEmptySlot(slots, fill.placed, entry);
    if (!target) return null;
    this.move(entryKey, this.slotOf(entryKey), target.key);
    return target.key;
  }

  /** Back to the rail. */
  sendToRail(entryKey: string): void {
    this.move(entryKey, this.slotOf(entryKey), RAIL);
  }

  /** Remove the pin, so Workday's evidence (or the rail, for a scheduled course) decides again. */
  unpin(entryKey: string): void {
    const sheet = degreeState.activeSheet;
    if (sheet) this.updatePins(sheet.id, pins => withoutPin(pins, entryKey));
  }

  /**
   * The record is going away. Pins on its transcript courses and on the sheet
   * built from it mean nothing without it; pins on scheduled courses and on
   * published sheets are the student's and stay.
   */
  forgetRecord(): void {
    this.update(c => {
      const pins: DegreeSheetConfig['pins'] = {};
      for (const [sheetId, sheetPins] of Object.entries(c.pins)) {
        if (sheetId.startsWith(`${WORKDAY_SHEET_ID}:`)) continue;
        const kept = Object.fromEntries(
          Object.entries(sheetPins).filter(([key]) => !key.startsWith('wd:')),
        );
        if (Object.keys(kept).length) pins[sheetId] = kept;
      }
      return {
        ...c,
        sheetId: c.sheetId === WORKDAY_SHEET_ID ? null : c.sheetId,
        pins,
      };
    });
  }

  private updatePins(
    sheetId: string,
    fn: (pins: Record<string, string>) => Record<string, string>,
  ): void {
    this.update(c => {
      const before = c.pins[sheetId] ?? {};
      const after = fn(before);
      if (after === before) return c;
      const { [sheetId]: _old, ...others } = c.pins;
      return {
        ...c,
        pins: Object.keys(after).length
          ? { ...others, [sheetId]: after }
          : others,
      };
    });
  }

  /**
   * Config is $state.raw, so every write reassigns it immutably, then
   * persists. A change to the pins also becomes an undo step (`recordUndo` is
   * off for the undo restoring them, and for choosing a sheet).
   */
  private update(
    fn: (config: DegreeSheetConfig) => DegreeSheetConfig,
    recordUndo = true,
  ): void {
    const prev = degreeState.config;
    const next = fn(prev);
    if (next === prev) return;
    degreeState.config = next;
    const result = this.storage?.saveDegreeConfig(next);
    if (result && !result.success) {
      logger.warn('Failed to persist degree config:', result.error);
    }
    if (recordUndo && next.pins !== prev.pins) this.profile?.recordUndoStep();
  }
}

function isValidConfig(value: unknown): value is DegreeSheetConfig {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Partial<DegreeSheetConfig>;
  return (
    c.schemaVersion === DEGREE_SHEET_CONFIG_VERSION &&
    (c.sheetId === null || typeof c.sheetId === 'string') &&
    typeof c.pins === 'object' &&
    c.pins !== null
  );
}

export const degreeSheetService = new DegreeSheetService();
