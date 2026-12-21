import type { ProfileStateManager } from '../../core/state/ProfileStateManager';
import type { TransactionalStorageManager } from '../../core/storage/TransactionalStorageManager';
import type { DegreeSheetConfig, StudentRecord } from '../../types/degree';
import { degreeState } from '../../svelte/degree/degreeState.svelte';
import { logger } from '../../utils/logger';
import { showNotice } from '../../svelte/modals/modalState.svelte';
import { autofill } from './sheet/autofill';
import { applyMove, placeAll } from './sheet/placement';
import { withoutWriting } from './sheet/writing';
import { readSheetConfig } from './sheet/sheetConfig';
import { sheetIdAfterImport } from './sheet/sheetSelection';
import { trackingSheetService } from './trackingSheetService';

type Texts = Record<string, string>;
type Marks = Pick<DegreeSheetConfig, 'placed' | 'written'>;

/**
 * Owns what the student decided on the Degree page: which tracking sheet they
 * use, where they put each course on it and what they typed. The UI talks only
 * to this service, which mutates degreeState and writes through to localStorage
 * on every change. The config is kept apart from the imported StudentRecord so
 * a re-import replaces the transcript without discarding the student's work.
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
   * Work on the sheet joins the schedules' undo history: Undo steps back
   * through both in the order they were made, instead of reaching past a
   * placement to the last schedule edit.
   */
  init(
    storage: TransactionalStorageManager,
    profile: ProfileStateManager,
  ): void {
    this.storage = storage;
    this.profile = profile;
    profile.registerUndoSlice({
      capture: (): Marks => {
        const { placed, written } = degreeState.config;
        return { placed, written };
      },
      restore: value =>
        this.update(c => ({ ...c, ...(value as Marks) }), false),
    });
    // Each save writes the whole config, so one made from a stale copy would
    // erase the other tab's work; and so would undoing to before it.
    storage.subscribeDegree(key => {
      if (key !== 'config') return;
      const marks = () =>
        JSON.stringify([degreeState.config.placed, degreeState.config.written]);
      const before = marks();
      this.load();
      if (marks() !== before) profile.seedUndoBaseline();
    });
  }

  /** Rehydrate the persisted config at startup. */
  load(): void {
    if (!this.storage) return;
    const result = this.storage.loadDegreeConfig();
    if (!result.valid || !result.data) return;
    const config = readSheetConfig(result.data);
    if (config) {
      degreeState.config = config;
    } else {
      logger.warn('Discarding a stored degree config that cannot be read');
      this.storage.saveDegreeConfig(null);
      showNotice({
        title: 'The Degree page has changed',
        message:
          "It now uses WPI's own tracking sheets, so the requirements you edited and the courses you placed on the old page could not be kept. Your schedules are not affected.",
      });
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
    this.ensureLoaded(true);
  }

  private async loadIndex(): Promise<void> {
    degreeState.indexStatus = 'loading';
    try {
      degreeState.index = await trackingSheetService.index();
      degreeState.indexStatus = 'ready';
    } catch (error) {
      logger.warn('Could not load the tracking sheet index', error);
      degreeState.indexStatus = 'error';
    }
  }

  private async loadSheet(id: string): Promise<void> {
    this.loadingSheetId = id;
    degreeState.sheetStatus = 'loading';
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
      }
    } finally {
      if (this.loadingSheetId === id) this.loadingSheetId = null;
    }
  }

  selectSheet(id: string): void {
    this.update(c => ({ ...c, sheetId: id }), false);
  }

  /**
   * Go to the sheet a newly imported record calls for. Resolves to whether the
   * student's own choice gave way to it. Needs the index, which an import from
   * another page finds not loaded; without it the choice stays.
   */
  async followRecord(
    previous: StudentRecord | null,
    record: StudentRecord,
  ): Promise<boolean> {
    if (!degreeState.index) await this.loadIndex();
    const { sheetId } = degreeState.config;
    const next = sheetIdAfterImport(
      sheetId,
      previous,
      record,
      degreeState.index,
    );
    if (next === sheetId) return false;
    this.update(c => ({ ...c, sheetId: next }), false);
    return true;
  }

  /**
   * Put a course in a box, or on the list, swapping with the course already
   * there. Anything typed in the box is erased to make room.
   */
  move(entryKey: string, to: string): void {
    const { activeSheet: sheet, fill, placements, written } = degreeState;
    if (!sheet || !fill) return;
    const from = degreeState.boxOf.get(entryKey) ?? null;
    const box = sheet.boxes.find(b => b.key === to);
    this.mark(
      sheet.id,
      applyMove(placements, fill, { entryKey, from, to }),
      box ? withoutWriting(box, written) : written,
    );
  }

  /**
   * Put every scheduled course with a certain home in its box, as one undo
   * step, and leave word of how it went. The rest stay on the list.
   */
  autofill(): void {
    const { activeSheet: sheet, fill, placements, written } = degreeState;
    if (!sheet || !fill) return;
    const boxes = autofill(sheet, fill, written);
    const placed = Object.keys(boxes).length;
    if (placed) this.mark(sheet.id, placeAll(placements, fill, boxes), written);
    // The status line talks about these first.
    degreeState.hold(null);
    degreeState.focusBox(null);
    degreeState.reportAutofill(placed);
  }

  /** Save what the student typed, under a writtenKey() or a field's key. */
  write(key: string, text: string): void {
    const { activeSheet: sheet, placements, written } = degreeState;
    if (!sheet || (written[key] ?? '') === text) return;
    const { [key]: _old, ...others } = written;
    this.mark(sheet.id, placements, text ? { ...others, [key]: text } : others);
  }

  /** Back to the sheet as Workday alone fills it. */
  startOver(): void {
    const sheet = degreeState.activeSheet;
    if (sheet) this.mark(sheet.id, {}, {});
  }

  /**
   * The record is going away. Where its courses were put means nothing without
   * it; scheduled courses and what was typed are the student's and stay.
   */
  forgetRecord(): void {
    this.update(c => ({
      ...c,
      placed: Object.fromEntries(
        Object.entries(c.placed).map(([id, placements]) => [
          id,
          Object.fromEntries(
            Object.entries(placements).filter(([key]) => key.startsWith('sc:')),
          ),
        ]),
      ),
    }));
  }

  private mark(sheetId: string, placements: Texts, written: Texts): void {
    this.update(c =>
      placements === (c.placed[sheetId] ?? null) &&
      written === (c.written[sheetId] ?? null)
        ? c
        : {
            ...c,
            placed: { ...c.placed, [sheetId]: placements },
            written: { ...c.written, [sheetId]: written },
          },
    );
  }

  /**
   * Config is $state.raw, so every write reassigns it immutably, then
   * persists. Work on the sheet also becomes an undo step (`recordUndo` is off
   * for the undo restoring it, and for choosing a sheet).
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
    if (recordUndo) this.profile?.recordUndoStep();
  }
}

export const degreeSheetService = new DegreeSheetService();
