import type { DegreeSheetConfig, StudentRecord } from '../../types/degree';
import { EMPTY_SHEET_CONFIG } from '../../types/degree';
import type {
  SheetBox,
  TrackingSheet,
  TrackingSheetIndex,
} from '../../types/trackingSheet';
import {
  chooseSheet,
  type SheetChoice,
} from '../../services/degree/sheet/sheetSelection';
import {
  buildSheetEntries,
  type SheetEntry,
} from '../../services/degree/sheet/sheetEntries';
import {
  fillSheet,
  type SheetFill,
} from '../../services/degree/sheet/fillSheet';
import { appState } from '../../core/state/appState.svelte';

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

type PickView = Extract<SheetChoice, { kind: 'pick' }>;

/** What the Degree page is showing. */
type DegreePageView =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  /** The student has to say which sheet. */
  | PickView
  | { kind: 'sheet'; sheet: TrackingSheet };

const NOTHING: Record<string, string> = {};

/**
 * Reactive state for the Degree page.
 *
 * `record` (the Workday import) and `config` (the student's work on the sheet)
 * are $state.raw: each is replaced wholesale and persisted, so they must stay
 * plain and structured-cloneable. The loaded sheet and index are raw too,
 * since nothing edits them in place.
 *
 * Everything else derives from them plus appState.selectedCourses, so the
 * sheet tracks the active schedule live.
 */
class DegreeState {
  record = $state.raw<StudentRecord | null>(null);
  status = $state<'empty' | 'parsing' | 'ready' | 'error'>('empty');
  errorMessage = $state<string | null>(null);

  /** Saved work has been read. Until then there is no sheet to write on. */
  loaded = $state(false);

  /** Persisted by DegreeSheetService. */
  config = $state.raw<DegreeSheetConfig>(EMPTY_SHEET_CONFIG);

  index = $state.raw<TrackingSheetIndex | null>(null);
  indexStatus = $state<LoadStatus>('idle');

  /** The last sheet fetched; it only counts while its id is the chosen one. */
  sheet = $state.raw<TrackingSheet | null>(null);
  sheetStatus = $state<LoadStatus>('idle');

  private workedSheets = $derived.by<string[]>(() => {
    const { placed, written } = this.config;
    return Object.keys(placed).filter(
      id =>
        Object.keys(placed[id]).length > 0 ||
        Object.keys(written[id] ?? {}).length > 0,
    );
  });

  choice = $derived.by<SheetChoice>(() =>
    this.loaded
      ? chooseSheet(
          this.config.sheetId,
          this.record,
          this.index,
          this.workedSheets,
        )
      : { kind: 'waiting' },
  );

  view = $derived.by<DegreePageView>(() => {
    const choice = this.choice;
    if (choice.kind === 'pick') return choice;
    if (choice.kind === 'waiting')
      return this.indexStatus === 'error'
        ? {
            kind: 'error',
            message: "WPI's tracking sheets could not be loaded.",
          }
        : { kind: 'loading' };
    if (this.sheet?.id === choice.id)
      return { kind: 'sheet', sheet: this.sheet };
    return this.sheetStatus === 'error'
      ? {
          kind: 'error',
          message: 'That tracking sheet could not be loaded.',
        }
      : { kind: 'loading' };
  });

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

  /** Where the student put courses on the active sheet. */
  placements = $derived.by<Record<string, string>>(
    () => this.config.placed[this.activeSheet?.id ?? ''] ?? NOTHING,
  );

  /** What the student typed on the active sheet. */
  written = $derived.by<Record<string, string>>(
    () => this.config.written[this.activeSheet?.id ?? ''] ?? NOTHING,
  );

  fill = $derived.by<SheetFill | null>(() =>
    this.activeSheet
      ? fillSheet(this.activeSheet, this.entries, this.placements, this.written)
      : null,
  );

  /** Entry key -> the box it sits in. */
  boxOf = $derived.by<Map<string, string>>(
    () =>
      new Map(
        Object.entries(this.fill?.placed ?? {}).map(([box, e]) => [e.key, box]),
      ),
  );

  private heldKey = $state.raw<string | null>(null);

  /** The course picked up and waiting for a box; the next box chosen gets it. */
  held = $derived.by<SheetEntry | null>(
    () => this.entries.find(e => e.key === this.heldKey) ?? null,
  );

  hold(entryKey: string | null): void {
    this.heldKey = entryKey;
  }

  private autofillReport = $state.raw<{
    placed: number;
    config: DegreeSheetConfig;
    entries: SheetEntry[];
  } | null>(null);

  /** How many courses the last autofill placed, until the sheet or the courses change. */
  autofilled = $derived.by<number | null>(() =>
    this.autofillReport?.config === this.config &&
    this.autofillReport.entries === this.entries
      ? this.autofillReport.placed
      : null,
  );

  reportAutofill(placed: number): void {
    this.hold(null);
    this.focusBox(null);
    this.autofillReport = {
      placed,
      config: this.config,
      entries: this.entries,
    };
  }

  private focusKey = $state.raw<string | null>(null);

  /** The empty box the student was last in, which the status line talks about. */
  focusedBox = $derived.by<SheetBox | null>(() =>
    this.focusKey === null || this.fill?.placed[this.focusKey]
      ? null
      : (this.activeSheet?.boxes.find(b => b.key === this.focusKey) ?? null),
  );

  focusBox(key: string | null): void {
    this.focusKey = key;
  }
}

export const degreeState = new DegreeState();
