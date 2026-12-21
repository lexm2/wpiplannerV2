import type {
  Schedule,
  SchedulePreferences,
  SelectedCourse,
} from '../../types/schedule';
import type {
  ComponentKind,
  Course,
  Section,
  SectionsByKind,
  Department,
} from '../../types/types';
import { ApplicationState } from '../../types/ApplicationState';
import { ScheduleState } from '../../types/ScheduleState';
import { TransactionalStorageManager } from '../storage/TransactionalStorageManager';
import { logger } from '../../utils/logger';
import { ExportDataSchema } from '../../types/export';
import { UndoRedoManager, type StateSnapshot } from './UndoRedoManager';
import { appState } from './appState.svelte';
import { TermBoundsService } from '../../utils/termBounds';
import { isYearPublished } from '../../utils/yearPublished';
import { reportCatalogDrift, type CatalogDrift } from './catalogDrift';
import { resolveSchedule } from './catalogReferences';
import { ProfileSync, type StoredChange } from './profileSync';

export interface ProfileState {
  activeScheduleId: string | null;
  schedules: Schedule[];
  readonly selectedCourses: SelectedCourse[];
  preferences: SchedulePreferences;
}

/**
 * State kept outside the schedules that still belongs in the one undo history
 * (the Degree page's course placements). It is captured into every history
 * entry and handed back on undo/redo, so a step of either kind undoes in the
 * order it was made.
 */
export interface UndoSlice {
  capture(): unknown;
  restore(value: unknown): void;
}

/** An export file read against the catalog; see parseImport. */
export type ImportParse =
  | {
      ok: true;
      schedules: Schedule[];
      skipped: string[][];
      activeIndex: number;
    }
  | { ok: false; error: string };

/** Two copies of the same course (code), from different catalog years. */
function isOtherYearCopy(a: Course, b: Course): boolean {
  return (
    a.id !== b.id &&
    a.departmentAbbr === b.departmentAbbr &&
    a.number === b.number
  );
}

/**
 * Every change to the application state goes through here: the edits, their undo
 * history and the save that follows each. ProfileSync does the saving.
 */
export class ProfileStateManager {
  private static instance: ProfileStateManager | null = null;
  private readonly sync: ProfileSync;
  private allDepartments: Department[] = [];
  private undoRedoManager: UndoRedoManager;
  private undoSlice: UndoSlice | null = null;
  private isRestoringState = false;
  private isBatchUpdate = false;

  private constructor(storageManager?: TransactionalStorageManager) {
    this.undoRedoManager = new UndoRedoManager();
    this.sync = new ProfileSync(
      storageManager ?? new TransactionalStorageManager(),
      change => this.takeIn(change),
    );
  }

  /**
   * The reactive application state. Reads/writes go to the runes singleton;
   * assigning a `$state.raw` field (e.g. `this.state.schedules = [...]`)
   * triggers reactivity, but in-place mutation does not - mutations below
   * always reassign immutably.
   */
  private get state(): ProfileState {
    return appState;
  }

  public static getInstance(): ProfileStateManager {
    if (!ProfileStateManager.instance) {
      ProfileStateManager.instance = new ProfileStateManager();
    }
    return ProfileStateManager.instance;
  }

  /**
   * Attach (or refresh) the catalog, and point every saved selection at its
   * live course and section objects. Storage loads before the catalog does,
   * so until this runs selections hold the stored copies, with stale seat
   * counts. Not an edit: nothing is saved and no undo step is recorded.
   */
  setCourseData(departments: Department[]): void {
    const firstCatalog = this.allDepartments.length === 0;
    this.allDepartments = departments;
    logger.log(
      `[CATALOG] Course catalog set with ${departments.length} departments`,
    );
    if (departments.length === 0) return;

    const drift: CatalogDrift[] = [];
    this.state.schedules = this.state.schedules.map(s => {
      const resolved = this.resolve(s, drift);
      this.sync.carryClean(s, resolved);
      return resolved;
    });
    // Later calls (the tutorial adding its courses) find the sections already
    // dropped, so only the first sees all there is to tell.
    if (firstCatalog) reportCatalogDrift(drift);
  }

  getActiveSchedule(): Schedule | null {
    if (!this.state.activeScheduleId) return null;
    return (
      this.state.schedules.find(s => s.id === this.state.activeScheduleId) ||
      null
    );
  }

  getAllSchedules(): Schedule[] {
    return [...this.state.schedules];
  }

  getSelectedCourses(): SelectedCourse[] {
    return [...this.state.selectedCourses];
  }

  getSelectedCourse(course: Course): SelectedCourse | undefined {
    return this.state.selectedCourses.find(sc => sc.course.id === course.id);
  }

  getPreferences(): SchedulePreferences {
    return { ...this.state.preferences };
  }

  hasPendingSaves(): boolean {
    return this.sync.hasPending();
  }

  /**
   * Immutably patch the SelectedCourse for `courseId` by reassigning the
   * selectedCourses array (required for `$state.raw` reactivity). Returns
   * whether a matching course was found.
   */
  private patchSelectedCourse(
    courseId: string,
    patch: (sc: SelectedCourse) => SelectedCourse,
  ): boolean {
    let found = false;
    const next = this.state.selectedCourses.map(sc => {
      if (sc.course.id === courseId) {
        found = true;
        return patch(sc);
      }
      return sc;
    });
    if (found) this.setActiveCourses(next);
    return found;
  }

  /** Replaces the active schedule's courses; the live selection derives from it. */
  private setActiveCourses(next: SelectedCourse[]): void {
    this.state.schedules = this.state.schedules.map(s =>
      s.id === this.state.activeScheduleId
        ? { ...s, selectedCourses: next }
        : s,
    );
  }

  /**
   * Set one component kind, leaving the others alone.
   *
   * `selected` is nested, so `{ ...sc, ...patch }` with a partial map would
   * replace the whole thing and silently drop the other kinds. Going through
   * here - rather than building a patch at the call site - is what keeps that
   * unrepresentable.
   */
  private setComponent(
    courseId: string,
    kind: ComponentKind,
    section: Section,
  ): boolean {
    return this.patchSelectedCourse(courseId, sc => ({
      ...sc,
      selected: { ...sc.selected, [kind]: section },
    }));
  }

  /** Clear every component kind for a course. */
  private clearComponents(courseId: string): boolean {
    return this.patchSelectedCourse(courseId, sc => ({ ...sc, selected: {} }));
  }

  selectCourse(course: Course, isRequired: boolean = false): void {
    this.update(() => {
      const existing = this.state.selectedCourses.find(
        sc => sc.course.id === course.id,
      );

      if (existing) {
        this.patchSelectedCourse(course.id, sc => ({ ...sc, isRequired }));
      } else {
        const selectedCourse: SelectedCourse = {
          course,
          selected: {},
          isRequired,
          lockedSections: new Set(),
        };
        // A saved copy of this course from another catalog year is the same
        // course to the student: replace it rather than hold both. Its picks
        // are CRNs of the old year and mean nothing here.
        const staleIndex = this.state.selectedCourses.findIndex(sc =>
          isOtherYearCopy(sc.course, course),
        );
        if (staleIndex >= 0) {
          const stale = this.state.selectedCourses[staleIndex];
          this.setActiveCourses(
            this.state.selectedCourses.map((sc, i) =>
              i === staleIndex
                ? {
                    ...selectedCourse,
                    isRequired: isRequired || stale.isRequired,
                    customColor: stale.customColor,
                    allowedTerms: stale.allowedTerms,
                  }
                : sc,
            ),
          );
        } else {
          this.setActiveCourses([
            ...this.state.selectedCourses,
            selectedCourse,
          ]);
        }
      }
    });
  }

  unselectCourse(course: Course): void {
    this.update(() => {
      const index = this.state.selectedCourses.findIndex(
        sc => sc.course.id === course.id,
      );
      if (index >= 0) {
        this.setActiveCourses(
          this.state.selectedCourses.filter(sc => sc.course.id !== course.id),
        );
      }
    });
  }

  setSelectedSection(course: Course, sectionNumber: string | null): void {
    this.update(() => {
      const selectedCourse = this.state.selectedCourses.find(
        sc => sc.course.id === course.id,
      );
      if (!selectedCourse) return;

      // A bare section number carries no kind, so it has to be recovered
      // from where the section sits in the course tree.
      let hit: { kind: ComponentKind; section: Section } | 'clear' | null =
        null;

      if (!sectionNumber) {
        hit = 'clear';
      } else if (course.lectures) {
        for (const lectureGroup of course.lectures) {
          if (lectureGroup.section.number === sectionNumber) {
            hit = { kind: 'lecture', section: lectureGroup.section };
            break;
          }
          const discussion = lectureGroup.compatibleDiscussions.find(
            d => d.number === sectionNumber,
          );
          if (discussion) {
            hit = { kind: 'discussion', section: discussion };
            break;
          }
          const lab = lectureGroup.compatibleLabs.find(
            l => l.number === sectionNumber,
          );
          if (lab) {
            hit = { kind: 'lab', section: lab };
            break;
          }
        }
      }

      // A standalone lab fills the same slot as a lecture group's lab.
      if (!hit && sectionNumber && course.standaloneLabs) {
        const lab = course.standaloneLabs.find(l => l.number === sectionNumber);
        if (lab) {
          hit = { kind: 'lab', section: lab };
        }
      }

      if (!hit) {
        logger.warn(
          `Section ${sectionNumber} not found in course ${course.departmentAbbr}${course.number}`,
        );
        return;
      }

      // Setting one kind deliberately leaves the others in place.
      if (hit === 'clear') {
        this.clearComponents(course.id);
      } else {
        this.setComponent(course.id, hit.kind, hit.section);
      }
    });
  }

  setSelectedComponents(course: Course, selected: SectionsByKind): void {
    this.update(() => {
      this.patchSelectedCourse(course.id, sc => ({ ...sc, selected }));
    });
  }

  setCourseColor(courseId: string, color: string): void {
    this.update(() => {
      this.patchSelectedCourse(courseId, sc => ({
        ...sc,
        customColor: color,
      }));
    });
  }

  /**
   * The academic year to select by default: the current academic year
   * (date-driven, from term bounds) when course data exists for it, otherwise
   * the newest year with data. Once the next year is published it takes over,
   * rather than waiting for the current year's last term to end.
   */
  getDefaultAcademicYear(now: Date = new Date()): number | undefined {
    const counts = new Map<number, number>();
    for (const course of this.allDepartments.flatMap(d => d.courses)) {
      if (course.academicYear)
        counts.set(
          course.academicYear,
          (counts.get(course.academicYear) ?? 0) + 1,
        );
    }
    if (!counts.size) return undefined;
    const current = TermBoundsService.getInstance().getCurrentAcademicYear(now);
    if (current === null || !counts.has(current)) {
      return Math.max(...counts.keys());
    }
    const next = current + 1;
    return isYearPublished(counts.get(next) ?? 0, counts.get(current) ?? 0)
      ? next
      : current;
  }

  createSchedule(name: string, id?: string, year?: number): Schedule {
    return this.update(() => {
      const schedule: Schedule = {
        id: id ?? this.generateScheduleId(),
        name,
        selectedCourses: [],
        generatedSchedules: [],
        year: year ?? this.getDefaultAcademicYear(),
      };

      this.state.schedules = [...this.state.schedules, schedule];
      return schedule;
    });
  }

  /** Adds a schedule built elsewhere (an import) under a fresh id. */
  createScheduleFrom(content: Omit<Schedule, 'id'>): Schedule {
    return this.update(() => {
      const schedule: Schedule = {
        ...content,
        id: this.generateScheduleId(),
        generatedSchedules: [],
      };
      this.state.schedules = [...this.state.schedules, schedule];
      return schedule;
    });
  }

  setActiveSchedule(scheduleId: string, source: string = 'user'): boolean {
    return this.update(() => {
      const schedule = this.state.schedules.find(s => s.id === scheduleId);
      if (!schedule) return false;

      this.state.activeScheduleId = scheduleId;

      this.undoRedoManager.clear();

      this.signalActivation(source);
      return true;
    });
  }

  updateSchedule(
    scheduleId: string,
    updates: Partial<Schedule>,
    source: string = 'user',
  ): boolean {
    return this.update(() => {
      const index = this.state.schedules.findIndex(s => s.id === scheduleId);
      if (index < 0) return false;

      const edited = { ...this.state.schedules[index], ...updates };
      const updated = updates.selectedCourses ? this.resolve(edited) : edited;
      this.state.schedules = this.state.schedules.map(s =>
        s.id === scheduleId ? updated : s,
      );

      if (scheduleId === this.state.activeScheduleId) {
        // Consumers of the active schedule refresh on this, for a course-list
        // change as well as a rename.
        this.signalActivation(source);
      }
      return true;
    });
  }

  deleteSchedule(scheduleId: string, source: string = 'user'): boolean {
    return this.update(() => {
      if (!this.state.schedules.some(s => s.id === scheduleId)) return false;

      if (this.state.schedules.length <= 1) {
        logger.warn('Cannot delete the only remaining schedule');
        return false;
      }

      this.state.schedules = this.state.schedules.filter(
        s => s.id !== scheduleId,
      );
      if (this.state.activeScheduleId === scheduleId) {
        this.activateFirstSchedule(source);
      }
      return true;
    });
  }

  private activateFirstSchedule(source: string): void {
    const next = this.state.schedules[0];
    this.state.activeScheduleId = next.id;
    this.signalActivation(source);
  }

  renameSchedule(
    scheduleId: string,
    newName: string,
    source: string = 'user',
  ): boolean {
    return this.updateSchedule(scheduleId, { name: newName }, source);
  }

  duplicateSchedule(scheduleId: string, newName: string): Schedule | null {
    const originalSchedule = this.state.schedules.find(
      s => s.id === scheduleId,
    );
    if (!originalSchedule) return null;

    return this.update(() => {
      const duplicatedSchedule: Schedule = {
        id: this.generateScheduleId(),
        name: newName,
        selectedCourses: [...originalSchedule.selectedCourses],
        generatedSchedules: [...originalSchedule.generatedSchedules],
        // Events are part of the plan: Auto-Schedule keeps classes clear of
        // them, so a copy without them would book over the student's commitments.
        ...(originalSchedule.localEvents && {
          localEvents: [...originalSchedule.localEvents],
        }),
        year: originalSchedule.year,
      };

      this.state.schedules = [...this.state.schedules, duplicatedSchedule];
      return duplicatedSchedule;
    });
  }

  updatePreferences(updates: Partial<SchedulePreferences>): void {
    this.update(() => {
      this.state.preferences = { ...this.state.preferences, ...updates };
    }, false);
  }

  bookmarkCourse(courseId: string): void {
    this.update(() => {
      const bookmarks = this.state.preferences.bookmarkedCourseIds ?? [];
      if (!bookmarks.includes(courseId)) {
        this.state.preferences = {
          ...this.state.preferences,
          bookmarkedCourseIds: [...bookmarks, courseId],
        };
      }
    });
  }

  unbookmarkCourse(courseId: string): void {
    this.update(() => {
      const bookmarks = this.state.preferences.bookmarkedCourseIds ?? [];
      const index = bookmarks.indexOf(courseId);
      if (index >= 0) {
        this.state.preferences = {
          ...this.state.preferences,
          bookmarkedCourseIds: bookmarks.filter(id => id !== courseId),
        };
      }
    });
  }

  getBookmarkedCourseIds(): string[] {
    return [...(this.state.preferences.bookmarkedCourseIds ?? [])];
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- consumed as a promise by callers
  async undo(): Promise<boolean> {
    return this.applyHistoryStep(
      this.undoRedoManager.undo(this.state.schedules),
    );
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- consumed as a promise by callers
  async redo(): Promise<boolean> {
    return this.applyHistoryStep(
      this.undoRedoManager.redo(this.state.schedules),
    );
  }

  private applyHistoryStep(snapshot: StateSnapshot | null): boolean {
    if (!snapshot) return false;

    this.isRestoringState = true;
    try {
      this.restoreFromSnapshot(snapshot);
      if (snapshot.extra !== undefined) this.undoSlice?.restore(snapshot.extra);
      this.save();
      return true;
    } finally {
      this.isRestoringState = false;
    }
  }

  registerUndoSlice(slice: UndoSlice): void {
    this.undoSlice = slice;
  }

  /**
   * Make the slice's current value a history step of its own, for changes that
   * touch no schedule and so never reach save().
   */
  recordUndoStep(): void {
    if (this.isRestoringState) return;
    this.undoRedoManager.captureSnapshot(
      this.state.activeScheduleId,
      this.state.schedules,
      this.state.preferences.bookmarkedCourseIds ?? [],
      this.undoSlice?.capture(),
    );
  }

  private restoreFromSnapshot(snapshot: StateSnapshot): void {
    this.state.activeScheduleId = snapshot.activeScheduleId;

    // A schedule the step left unchanged comes back as the live object and
    // keeps it (and so its clean state). The rest are parsed copies that no
    // longer point at the catalog, so they are resolved again (as
    // loadFromStorage and setCourseData do) - all of them, not just the
    // active one, because switching to another schedule reads these.
    const live = new Set(this.state.schedules);
    this.state.schedules = snapshot.schedules.map(s =>
      live.has(s) ? s : this.resolve(s),
    );
    this.state.preferences = {
      ...this.state.preferences,
      bookmarkedCourseIds: snapshot.bookmarks,
    };
  }

  /**
   * Records the as-loaded state as history[0] so the user's first change is
   * undoable. `canUndo()` needs `currentIndex > 0`, so without this the first
   * captured snapshot becomes the baseline and cannot be stepped back past.
   * Call after the catalog is attached and before any user edit, and again
   * whenever another tab changes something it holds: a step restores the whole
   * profile, so one recorded before that change would undo it too.
   */
  seedUndoBaseline(): void {
    this.undoRedoManager.captureBaseline(
      this.state.activeScheduleId,
      this.state.schedules,
      this.state.preferences.bookmarkedCourseIds ?? [],
      this.undoSlice?.capture(),
    );
  }

  canUndo(): boolean {
    return this.undoRedoManager.canUndo();
  }

  save(skipSnapshot = false): void {
    if (!skipSnapshot) this.recordUndoStep();
    this.sync.save();
  }

  async loadFromStorage(): Promise<boolean> {
    try {
      const preferences = this.sync.loadPreferences();
      if (preferences) this.state.preferences = preferences;

      const stored = await this.sync.loadSchedules();
      if (stored.schedules) {
        this.state.schedules = stored.schedules.map(s => this.resolve(s));
        // As loaded, every schedule is what storage holds: only an edit makes
        // one dirty, so this tab's first save writes just what it changed.
        for (const s of this.state.schedules) this.sync.markClean(s);
      }
      // The saved id can name a schedule that was not loaded back, like a
      // tutorial schedule from an older build. Fall back to the first real one.
      const { schedules } = this.state;
      this.state.activeScheduleId =
        schedules.find(s => s.id === stored.activeScheduleId)?.id ??
        schedules[0]?.id ??
        null;
    } catch (error) {
      logger.error('Load failed:', error);
      return false;
    }
    if (this.state.schedules.length === 0) this.startFresh();
    return true;
  }

  /** Shows what another tab stored. Not an edit: nothing is written for it. */
  private takeIn(change: StoredChange): void {
    if (change.type === 'preferences') {
      const before = JSON.stringify(this.getBookmarkedCourseIds());
      this.state.preferences = change.preferences;
      // History holds only the bookmarks, so a new theme leaves it good.
      if (JSON.stringify(this.getBookmarkedCourseIds()) === before) return;
    } else if (change.type === 'schedule') {
      const taken = this.resolve(change.schedule);
      const { schedules } = this.state;
      this.state.schedules = schedules.some(s => s.id === taken.id)
        ? schedules.map(s => (s.id === taken.id ? taken : s))
        : [...schedules, taken];
      this.sync.markClean(taken);
      if (taken.id === this.state.activeScheduleId) {
        this.signalActivation('remote');
      }
    } else {
      this.state.schedules = this.state.schedules.filter(
        s => s.id !== change.id,
      );
      // The other tab deleted the last one.
      if (this.state.schedules.length === 0) this.startFresh();
      else if (change.id === this.state.activeScheduleId) {
        this.activateFirstSchedule('remote');
      }
    }
    this.seedUndoBaseline();
  }

  clearAllData(): Promise<{ success: boolean; error?: string }> {
    return this.sync.clear(() => {
      this.state.schedules = [];
      this.state.activeScheduleId = null;
      this.state.preferences = { theme: 'wpi-dark', bookmarkedCourseIds: [] };
      this.startFresh();
    });
  }

  private startFresh(): void {
    const fresh = this.createSchedule('My Schedule');
    this.setActiveSchedule(fresh.id, 'system');
  }

  private resolve(schedule: Schedule, drift?: CatalogDrift[]): Schedule {
    return resolveSchedule(schedule, this.allDepartments, drift);
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- awaited by callers
  async exportData(): Promise<string | null> {
    const applicationState = this.createApplicationState();
    const minimalData = applicationState.toMinimalFormat();
    return JSON.stringify(minimalData);
  }

  private createApplicationState(): ApplicationState {
    const schedules = this.state.schedules.map(s =>
      ScheduleState.fromSchedule(s),
    );
    return new ApplicationState(
      this.state.activeScheduleId,
      schedules,
      this.state.preferences,
    );
  }

  /**
   * Reads an export file against the live catalog. Courses the catalog lacks
   * are left out and named in `skipped` (parallel to `schedules`), so one
   * stale course never costs the rest of the file.
   */
  parseImport(text: string): ImportParse {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return {
        ok: false,
        error: 'This file is not valid JSON, so it cannot be a planner export.',
      };
    }
    const parsed = ExportDataSchema.safeParse(json);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          'This file is not a planner export, or it is damaged. Pick a file saved with Export or Export All.',
      };
    }
    if (!parsed.data.v.startsWith('4')) {
      return {
        ok: false,
        error:
          'Unsupported import format. Please export your schedules again using the latest version.',
      };
    }
    const state = ApplicationState.fromMinimalFormat(
      parsed.data,
      this.allDepartments,
    );
    return {
      ok: true,
      schedules: state.schedules.map(s => s.toSchedule()),
      skipped: state.skippedCourseIds,
      activeIndex: state.getActiveScheduleIndex(),
    };
  }

  /**
   * Signal that the active schedule was (re)activated or its metadata changed.
   * Publishes a fresh activation event object; consumers `watch` it and read
   * `.source` to branch on origin.
   */
  private signalActivation(source: string): void {
    appState.activation = { source };
  }

  // In batch mode the trailing save is skipped; withBatch saves once at the end.
  private update<T>(fn: () => T, undoable = true): T {
    const result = fn();
    if (!this.isBatchUpdate) this.save(!undoable);
    return result;
  }

  /**
   * Run multiple state updates in batch mode, saving once at the end.
   * @param skipSnapshot - Skip expensive snapshot capture during save (useful for rapid navigation)
   */
  async withBatch<T>(fn: () => Promise<T>, skipSnapshot = false): Promise<T> {
    const wasBatch = this.isBatchUpdate;
    if (!wasBatch) {
      this.isBatchUpdate = true;
    }

    try {
      return await fn();
    } finally {
      if (!wasBatch) {
        this.isBatchUpdate = false;
        this.save(skipSnapshot);
      }
    }
  }

  private generateScheduleId(): string {
    return `schedule_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
  }
}
