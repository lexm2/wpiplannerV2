import type { DegreeSheetConfig, StudentRecord } from '../../types/degree';
import { EMPTY_SHEET_CONFIG } from '../../types/degree';
import type {
  TrackingSheet,
  TrackingSheetIndex,
} from '../../types/trackingSheet';
import {
  chooseSheet,
  type SheetChoice,
} from '../../services/degree/sheet/sheetChoice';
import { sheetFromRecord } from '../../services/degree/sheet/sheetFromRecord';
import {
  buildSheetEntries,
  type SheetEntry,
} from '../../services/degree/sheet/sheetEntries';
import {
  fillSheet,
  type SheetFill,
} from '../../services/degree/sheet/fillSheet';
import {
  slotsBySection,
  type SheetSlotRefs,
} from '../../services/degree/sheet/sectionSlots';
import { appState } from '../../core/state/appState.svelte';
import { openModal } from '../../services/ui/uiState.svelte';

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/** What the Degree page is showing. */
type DegreePageView =
  /** No record and no chosen sheet: the import view. */
  | { kind: 'import' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | {
      kind: 'sheet';
      sheet: TrackingSheet;
      /** True for the sheet built from the Workday export. */
      workday: boolean;
      /** Why a published sheet is not showing, when it is not. */
      choice: SheetChoice | null;
      /** A line to show when the sheet fell back because a download failed. */
      note: string | null;
    };

/**
 * Reactive state for the Degree page.
 *
 * `record` (the Workday import) and `config` (the student's sheet choice and
 * pins) are $state.raw: each is replaced wholesale and persisted, so they must
 * stay plain and structured-cloneable. The loaded sheet and index are raw too,
 * since nothing edits them in place.
 *
 * Everything else derives from them plus appState.selectedCourses, so the
 * fill and the rail track the active schedule live.
 */
class DegreeState {
  record = $state.raw<StudentRecord | null>(null);
  status = $state<'empty' | 'parsing' | 'ready' | 'error'>('empty');
  errorMessage = $state<string | null>(null);

  /** Sheet choice and pins; persisted by DegreeSheetService. */
  config = $state.raw<DegreeSheetConfig>(EMPTY_SHEET_CONFIG);

  index = $state.raw<TrackingSheetIndex | null>(null);
  indexStatus = $state<LoadStatus>('idle');
  indexError = $state<string | null>(null);

  /** The last published sheet fetched; it only counts while its id is the chosen one. */
  sheet = $state.raw<TrackingSheet | null>(null);
  sheetStatus = $state<LoadStatus>('idle');
  sheetError = $state<string | null>(null);

  choice = $derived.by<SheetChoice>(() =>
    chooseSheet(this.config.sheetId, this.record, this.index),
  );

  /** The sheet built from the Workday export, for when no published sheet applies. */
  workdaySheet = $derived.by<TrackingSheet | null>(() =>
    this.record ? sheetFromRecord(this.record) : null,
  );

  view = $derived.by<DegreePageView>(() => {
    const choice = this.choice;
    if (choice.kind === 'none') return { kind: 'import' };

    const fallback = this.workdaySheet;
    const fallBackTo = (note: string): DegreePageView =>
      fallback
        ? { kind: 'sheet', sheet: fallback, workday: true, choice: null, note }
        : {
            kind: 'error',
            message: this.sheetError ?? this.indexError ?? note,
          };

    if (choice.kind === 'waiting') {
      return this.indexStatus === 'error'
        ? fallBackTo(
            "WPI's tracking sheets could not be loaded, so this is built from your Workday export.",
          )
        : { kind: 'loading' };
    }
    if (choice.kind === 'workday') {
      return fallback
        ? { kind: 'sheet', sheet: fallback, workday: true, choice, note: null }
        : { kind: 'import' };
    }
    if (this.sheet?.id === choice.id)
      return {
        kind: 'sheet',
        sheet: this.sheet,
        workday: false,
        choice,
        note: null,
      };
    if (this.sheetStatus === 'error')
      return fallBackTo(
        'That tracking sheet could not be loaded, so this is built from your Workday export.',
      );
    return { kind: 'loading' };
  });

  /** The sheet being filled, whatever its source. */
  activeSheet = $derived.by<TrackingSheet | null>(() =>
    this.view.kind === 'sheet' ? this.view.sheet : null,
  );

  /** Transcript courses, then the active schedule's. */
  entries = $derived.by<SheetEntry[]>(() =>
    buildSheetEntries(
      this.record,
      appState.selectedCourses,
      appState.activeSchedule?.year ?? null,
    ),
  );

  /** The pins for the active sheet. */
  pins = $derived.by<Record<string, string>>(() => {
    const id = this.activeSheet?.id;
    return (id && this.config.pins[id]) || {};
  });

  fill = $derived.by<SheetFill | null>(() =>
    this.activeSheet
      ? fillSheet(this.activeSheet, this.entries, this.pins)
      : null,
  );

  /** The active sheet's slots, grouped by section. */
  slotRefs = $derived.by<SheetSlotRefs | null>(() =>
    this.activeSheet ? slotsBySection(this.activeSheet) : null,
  );

  /** Entry key -> entry, for the drag and the menus. */
  entryByKey = $derived.by<Map<string, SheetEntry>>(
    () => new Map(this.entries.map(e => [e.key, e])),
  );

  /** Entries the student can act on: everything on the rail but what Workday does not count. */
  actionable = $derived.by<SheetEntry[]>(
    () =>
      this.fill?.rail
        .filter(r => r.reason !== 'not_counted')
        .map(r => r.entry) ?? [],
  );

  /** Whether the phone's "To place" list is open. Not persisted. */
  toPlaceOpen = $state(true);

  /** The entry the phone's Move sheet is placing, while it is open. */
  moving = $state.raw<string | null>(null);

  /** Whether the header's Change sheet panel is open. Not persisted. */
  changing = $state(false);
}

export const degreeState = new DegreeState();

/**
 * Open the phone's Move sheet for an entry: the touch path for placing it,
 * standing in for both dragging and the Assign menu there.
 */
export function openMoveSheet(entryKey: string): void {
  degreeState.moving = entryKey;
  openModal('move-course');
}
