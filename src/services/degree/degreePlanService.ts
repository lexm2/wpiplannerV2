import { appState } from '../../core/state/appState.svelte';
import { setPage, showAppError } from '../ui/uiState.svelte';
import type { ProfileStateManager } from '../../core/state/ProfileStateManager';
import type { FilterService } from '../filtering/FilterService';
import type {
  DegreeBucketFilterCriteria,
  GraduateLevelFilterCriteria,
} from '../../types/filters';
import { findCatalogCourse } from './catalogLookup';
import { acceptsToBrowseCriteria, hasRule } from './sheet/sheetAccepts';
import type { SheetBox, TrackingSheet } from '../../types/trackingSheet';
import { degreeState } from '../../svelte/degree/degreeState.svelte';
import { courseListState } from '../../svelte/courseListState.svelte';

/** Separates the sheet id from the box key in the filter's `slotRef`. */
const SLOT_REF_SEPARATOR = '::';

/**
 * Navigation out of the Degree page and into the planner: finding courses for a box
 * and opening a degree course's catalog entry. Dependencies are injected once
 * via init(), matching the other standalone scheduling services.
 */
class DegreePlanService {
  private profileStateManager: ProfileStateManager | null = null;
  private filterService: FilterService | null = null;
  /**
   * The course level the student had before Browse narrowed it to
   * undergraduate, so ending the Browse can put it back. null when there was
   * no level filter (All); undefined when no Browse has captured one.
   */
  private levelBeforeBrowse: GraduateLevelFilterCriteria | null | undefined;

  init(
    profileStateManager: ProfileStateManager,
    filterService: FilterService,
  ): void {
    this.profileStateManager = profileStateManager;
    this.filterService = filterService;
  }

  /**
   * Whether the sheet says which courses the box takes. IQP and MQP rows do
   * not: WPI's catalog has no such course.
   */
  canBrowse(box: SheetBox): boolean {
    return hasRule(box.accepts);
  }

  /**
   * From an empty box: filter the courses page to the courses it takes (+ the
   * active academic year), leaving out any already taken or scheduled, and
   * navigate there so the student can pick one. Does nothing for a box with
   * nothing to browse by (see canBrowse).
   */
  browseForBox(sheet: TrackingSheet, box: SheetBox): void {
    const criteria = this.browseCriteria(sheet, box);
    if (criteria) this.browse(criteria);
  }

  /**
   * Bring the active degree filter back in step with the record and the active
   * schedule, which its exclusion list was computed from. Re-adds the criteria
   * freshly computed for the same box, without navigating or touching any
   * other filter; drops the filter when its sheet or box is gone (record
   * cleared, another sheet chosen) or no longer has anything to browse by.
   * While the sheet is still downloading it leaves the filter alone, since
   * nothing can be said yet. A filter that was not set from a box is left alone.
   */
  refreshBrowse(): void {
    if (!this.filterService) return;
    const current =
      this.filterService.getCriteria<DegreeBucketFilterCriteria>(
        'degreeBucket',
      );
    if (!current?.slotRef) return;

    const view = degreeState.view;
    if (view.kind === 'loading') return;

    const [sheetId, boxKey] = current.slotRef.split(SLOT_REF_SEPARATOR);
    const sheet = degreeState.activeSheet;
    const box =
      sheet?.id === sheetId
        ? sheet.boxes.find(b => b.key === boxKey)
        : undefined;
    const criteria = sheet && box ? this.browseCriteria(sheet, box) : null;
    if (criteria) this.filterService.addFilter('degreeBucket', criteria);
    else this.endBrowse();
  }

  /**
   * Stop filtering by a box and give back what Browse took over: the
   * course level goes back to what it was, unless the student has changed it
   * since (their choice wins).
   */
  endBrowse(): void {
    const filters = this.filterService;
    if (!filters) return;
    filters.removeFilter('degreeBucket');

    const before = this.levelBeforeBrowse;
    this.levelBeforeBrowse = undefined;
    if (before === undefined) return;
    const now =
      filters.getCriteria<GraduateLevelFilterCriteria>('graduateLevel');
    const stillBrowseLevel =
      now?.level === 'undergraduate' && now.undergradLevel === undefined;
    if (!stillBrowseLevel) return;
    if (before) filters.addFilter('graduateLevel', before);
    else filters.removeFilter('graduateLevel');
  }

  /** The degree filter for a box: its rule, minus what is already covered. */
  private browseCriteria(
    sheet: TrackingSheet,
    box: SheetBox,
  ): DegreeBucketFilterCriteria | null {
    return acceptsToBrowseCriteria(
      box.accepts,
      this.coveredCodes(),
      box.label,
      `${sheet.id}${SLOT_REF_SEPARATOR}${box.key}`,
    );
  }

  /** Codes already taken, in progress, or in the active schedule. */
  private coveredCodes(): string[] {
    const codes = new Set(degreeState.record?.courses.map(c => c.code) ?? []);
    for (const sc of appState.selectedCourses)
      codes.add(`${sc.course.departmentAbbr} ${sc.course.number}`);
    return [...codes];
  }

  /**
   * Apply the degree filter for the active schedule's year and go to the
   * planner.
   */
  private browse(criteria: DegreeBucketFilterCriteria): void {
    if (!this.filterService) return;

    // Capture the level only when a Browse is starting: switching boxes while
    // already browsing must not remember Browse's own undergraduate filter.
    if (!this.filterService.hasFilter('degreeBucket')) {
      this.levelBeforeBrowse =
        this.filterService.getCriteria<GraduateLevelFilterCriteria>(
          'graduateLevel',
        ) ?? null;
    }
    this.filterService.addFilter('degreeBucket', criteria);
    // A department's courses include their graduate courses, which swamp the
    // list; the visible level toggle lets the user flip it back.
    this.filterService.addFilter('graduateLevel', { level: 'undergraduate' });
    // The degree filter says which departments; a leftover department filter
    // would narrow it further, or to nothing.
    this.filterService.removeFilter('department');

    // A search left behind by openCourse would narrow the box's courses down
    // to that one code, or to nothing.
    this.filterService.removeFilter('searchText');

    const year =
      appState.activeSchedule?.year ??
      this.profileStateManager?.getDefaultAcademicYear();
    if (year !== undefined) {
      this.filterService.addFilter('academicYear', { year });
    }

    setPage('planner');
  }

  /**
   * Open a degree course's catalog entry on the classes (planner) page: resolve
   * the linked Course, surface it (search + year filter), select it so the
   * detail panel shows it, and scroll its list entry into view. If the catalog
   * has no such course, alert and do nothing else.
   */
  openCourse(code: string, year: number | null): void {
    const preferredYear =
      year ??
      appState.activeSchedule?.year ??
      this.profileStateManager?.getDefaultAcademicYear() ??
      null;
    const course = findCatalogCourse(
      code,
      preferredYear,
      appState.loadedDepartments,
    );

    if (!course) {
      showAppError(`${code} could not be found in the course catalog.`);
      return;
    }

    if (this.filterService) {
      // The requirement and department filters list other courses by design;
      // left on, they hide the one just asked for.
      this.endBrowse();
      this.filterService.removeFilter('department');
      this.filterService.addFilter('searchText', {
        query: `${course.departmentAbbr}${course.number}`,
      });
      if (course.academicYear !== undefined) {
        this.filterService.addFilter('academicYear', {
          year: course.academicYear,
        });
      }
    }

    courseListState.selectedCourse = course;
    setPage('planner');
    scrollCourseIntoView(course.id);
  }
}

/** Best-effort scroll of a course's list entry into view once the planner renders it. */
function scrollCourseIntoView(courseId: string): void {
  if (
    typeof document === 'undefined' ||
    typeof requestAnimationFrame !== 'function'
  )
    return;
  const selector = `#course-container [data-course-id="${typeof CSS !== 'undefined' ? CSS.escape(courseId) : courseId}"]`;
  let tries = 0;
  const tick = () => {
    const el = document.querySelector(selector);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (tries++ < 12) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export const degreePlanService = new DegreePlanService();
