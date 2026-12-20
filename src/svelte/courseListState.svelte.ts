/**
 * Shared state for the classes-page course list: which course is selected, and
 * how much of the filtered list is rendered.
 *
 * Selection is the bridge between CourseList / SelectedCoursesPanel
 * and CourseDescription.svelte. CourseList and SelectedCoursesPanel set
 * `selectedCourse` (the full Course object) on item click. CourseDescription
 * reads it directly to render the description panel. `selectedCourseId` is a
 * getter so id-only reads (e.g. CourseList's `active` highlight) stay cheap -
 * reading a `$state.raw` field through a getter is still reactive inside
 * `$derived`/templates.
 *
 * Paging lives here rather than in CourseList so the tutorial can grow the
 * window to bring a step's target into the DOM.
 */
import type { Course } from '../types/types';

const PAGE_SIZE = 100;

class CourseListState {
  // A fresh request lets a repeated badge click reveal the same card again.
  sectionTarget = $state.raw<{ crn: number } | null>(null);
  private course = $state.raw<Course | null>(null);

  get selectedCourse(): Course | null {
    return this.course;
  }

  set selectedCourse(course: Course | null) {
    this.course = course;
    this.sectionTarget = null;
  }

  get selectedCourseId(): string | null {
    return this.selectedCourse?.id ?? null;
  }

  /** How many of the filtered, sorted courses the list renders. */
  shownCount = $state(PAGE_SIZE);

  /** Render one more page. Unclamped - the list slices against it. */
  showMore(): void {
    this.shownCount += PAGE_SIZE;
  }

  /** Back to the first page - a new result set starts at the top. */
  resetPaging(): void {
    this.shownCount = PAGE_SIZE;
  }
}

export const courseListState = new CourseListState();
