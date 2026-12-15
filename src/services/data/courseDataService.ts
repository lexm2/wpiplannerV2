import type {
  Department,
  Course,
  Section,
  LectureGroup,
} from '../../types/types';
import type { RawCourse } from '../../types/rawData';
import { appState } from '../../core/state/appState.svelte';
import { logger } from '../../utils/logger';
import { SearchIndex } from '../../utils/searchUtils';
import { parseCatalog, parseCourse } from './parseCatalog';

const courseList = (departments: Department[]) =>
  departments.flatMap(d => d.courses);

/**
 * Fetches the WPI course catalog and parses it with parseCatalog.
 * Publishes the catalog by reassigning `appState.loadedDepartments`; consumers react to that.
 */
export class CourseDataService {
  private static readonly WPI_COURSE_DATA_URL =
    './course-data-constructed.json';
  private departments: Department[] | null = null;
  // Started by prefetchCourseData(), consumed by the next loadCourseData().
  private prefetched: Promise<Department[]> | null = null;
  /** Search over the loaded catalog; empty until it loads. */
  private searchIndex = new SearchIndex();

  constructor() {}

  getSearchIndex(): SearchIndex {
    return this.searchIndex;
  }

  /**
   * Starts the fetch + parse without publishing anything, so the download
   * overlaps the rest of startup. loadCourseData() picks up the result; a
   * failure stays parked until then and surfaces there, as if it had fetched.
   */
  prefetchCourseData(): void {
    if (this.prefetched) return;
    const pending = this.fetchFreshData();
    // Marks the rejection handled for the window between now and the await in
    // loadCourseData() (or forever, if an earlier startup step throws first).
    pending.catch(() => {});
    this.prefetched = pending;
  }

  async loadCourseData(): Promise<Department[]> {
    try {
      const pending = this.prefetched ?? this.fetchFreshData();
      this.prefetched = null;
      const fresh = await pending;
      // Learn the search vocabulary now rather than on the first keystroke,
      // which would otherwise pause to read every course. A new index per
      // load: nothing the old courses taught carries over.
      const searchIndex = new SearchIndex(courseList(fresh));
      this.departments = fresh;
      this.searchIndex = searchIndex;
      appState.loadedDepartments = fresh;

      return fresh;
    } catch (error) {
      logger.error('Failed to load course data:', error);
      throw new Error('No course data available', { cause: error });
    }
  }

  private async fetchFreshData(): Promise<Department[]> {
    const response = await fetch(CourseDataService.WPI_COURSE_DATA_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      cache: 'no-cache',
    });

    if (!response.ok) {
      throw new Error(
        `Failed to fetch course data: ${response.status} ${response.statusText}`,
      );
    }

    return parseCatalog(await response.json());
  }

  getAllDepartments(): Department[] {
    return this.departments ?? [];
  }

  /** Empty if the course is lab-only. */
  getLecturesForCourse(course: Course): LectureGroup[] {
    return course.lectures || [];
  }

  getDiscussionsForLecture(course: Course, lectureSection: Section): Section[] {
    if (!course.lectures) return [];

    const lectureGroup = course.lectures.find(
      lg => lg.section.crn === lectureSection.crn,
    );
    return lectureGroup?.compatibleDiscussions ?? [];
  }

  getLabsForLecture(course: Course, lectureSection: Section): Section[] {
    if (!course.lectures) return [];

    const lectureGroup = course.lectures.find(
      lg => lg.section.crn === lectureSection.crn,
    );
    return lectureGroup?.compatibleLabs ?? [];
  }

  /** Empty if the course has lectures or no standalone labs. */
  getStandaloneLabs(course: Course): Section[] {
    return course.standaloneLabs || [];
  }

  /** True if the course has lecture groups (vs. flat/standalone-lab structure). */
  isHierarchicalCourse(course: Course): boolean {
    return (course.lectures && course.lectures.length > 0) || false;
  }

  /** Lab-only: no lectures, only standalone labs. */
  isLabOnlyCourse(course: Course): boolean {
    return (
      ((!course.lectures || course.lectures.length === 0) &&
        course.standaloneLabs &&
        course.standaloneLabs.length > 0) ||
      false
    );
  }

  filterDepartments(predicate: (d: Department) => boolean): void {
    if (!this.departments) return;
    this.departments = this.departments.filter(predicate);
    this.notifyDataRefreshed();
  }

  /**
   * `year` stamps the courses into the year the student is planning, or the
   * year filter would hide them all once the catalog moves past the file's.
   */
  async addTutorialDepartment(year?: number): Promise<void> {
    if (!this.departments) return;
    const response = await fetch('./tutorial-courses.json', {
      cache: 'no-cache',
    });
    if (!response.ok) {
      throw new Error(
        `Failed to fetch tutorial courses: ${response.status} ${response.statusText}`,
      );
    }
    const json = (await response.json()) as { courses: RawCourse[] };
    const tutorial = { abbreviation: 'TUT', name: 'Tutorial' };
    const parsedCourses = json.courses.map(raw => ({
      ...parseCourse(raw, tutorial),
      ...(year !== undefined && { academicYear: year }),
      transient: true,
    }));
    const tutDept: Department = { ...tutorial, courses: parsedCourses };
    this.departments = [
      tutDept,
      ...this.departments.filter(d => d.abbreviation !== 'TUT'),
    ];
    this.notifyDataRefreshed();
  }

  private notifyDataRefreshed(): void {
    if (!this.departments) {
      logger.warn('[CourseDataService] Cannot notify refresh - no data loaded');
      return;
    }

    // The same course objects plus any added (the tutorial's): nothing to
    // forget, and only the new courses are read.
    this.searchIndex.add(courseList(this.departments));
    appState.loadedDepartments = this.departments;
  }
}
