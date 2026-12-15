import { Course } from '../../types/types';
import { ActiveFilter, SearchTextFilterCriteria } from '../../types/filters';
import { FilterState } from '../../core/filtering/FilterState';
import {
  SectionBasedFilter,
  acceptsCriteria,
  applyFilters,
  flattenCoursesToSections,
  reconstructCourses,
} from '../../core/filtering/SectionFilterPipeline';
import { SearchTextFilter } from '../../core/filtering/filters/SearchTextFilter';
import { FilterableSection } from '../../types/filterableUnit';
import { getAllSections } from '../../utils/courseUtils';
import type { FilterOption } from '../../types/common';
import { logger } from '../../utils/logger';
import { countActiveFilters } from './advancedFilterCount';

export class FilterService {
  private filterState = new FilterState();
  private registeredFilters: Map<string, SectionBasedFilter> = new Map();

  registerFilter(filter: SectionBasedFilter): void {
    this.registeredFilters.set(filter.id, filter);
  }

  addFilter(filterId: string, criteria: unknown): boolean {
    const filter = this.registeredFilters.get(filterId);
    if (!filter) {
      logger.error(`Filter '${filterId}' is not registered`);
      return false;
    }

    if (!acceptsCriteria(filter, criteria)) {
      logger.error(`Invalid criteria for filter '${filterId}'`);
      return false;
    }

    const displayValue = filter.getDisplayValue(criteria);
    this.filterState.addFilter(filterId, filter.name, criteria, displayValue);
    return true;
  }

  updateFilter(filterId: string, criteria: unknown): boolean {
    const filter = this.registeredFilters.get(filterId);
    if (!filter) {
      return false;
    }

    if (!acceptsCriteria(filter, criteria)) {
      return false;
    }

    const displayValue = filter.getDisplayValue(criteria);
    return this.filterState.updateFilter(filterId, criteria, displayValue);
  }

  removeFilter(filterId: string): boolean {
    return this.filterState.removeFilter(filterId);
  }

  clearFilters(): void {
    this.filterState.clearFilters();
  }

  resetFilters(year?: number): void {
    this.filterState.clearFilters();
    if (year !== undefined) {
      this.addFilter('academicYear', { year });
    }
  }

  /** Whether the student has set any filter beyond the default academic year. */
  hasNonDefaultFilters(scheduleYear: number | undefined): boolean {
    return this.getFilterCount(scheduleYear) > 0;
  }

  hasFilter(filterId: string): boolean {
    return this.filterState.hasFilter(filterId);
  }

  getActiveFilters(): ActiveFilter[] {
    return this.filterState.getActiveFilters();
  }

  /**
   * Reactive, typed accessor for a single filter's criteria. Reads the
   * SvelteMap-backed FilterState, so it stays reactive inside
   * `$derived`/templates.
   */
  getCriteria<T>(filterId: string): T | undefined {
    return this.filterState.getFilter(filterId)?.criteria as T | undefined;
  }

  /** Filters the student set; the default academic year is not counted. */
  getFilterCount(scheduleYear: number | undefined): number {
    return countActiveFilters(this.getActiveFilters(), scheduleYear);
  }

  isEmpty(): boolean {
    return this.filterState.isEmpty();
  }

  /** Flattens `courses` and runs every active filter not in `exclude`. */
  private run(
    courses: Course[],
    exclude: readonly string[],
  ): FilterableSection[] {
    const pairs: { filter: SectionBasedFilter; criteria: unknown }[] = [];
    for (const { id, criteria } of this.getActiveFilters()) {
      const filter = this.registeredFilters.get(id);
      if (filter && !exclude.includes(id)) pairs.push({ filter, criteria });
    }
    return applyFilters(flattenCoursesToSections(courses), pairs);
  }

  apply(courses: Course[]): FilterableSection[] {
    return this.run(courses, []);
  }

  resolveToCourses(sections: FilterableSection[]): Course[] {
    return reconstructCourses(sections);
  }

  filterCourses(courses: Course[]): Course[] {
    if (this.isEmpty()) {
      return courses;
    }

    let filteredCourses = reconstructCourses(this.run(courses, []));

    // A search criterion was only accepted through the registered
    // SearchTextFilter, which ranks by the index it matched with.
    const searchCriteria =
      this.getCriteria<SearchTextFilterCriteria>('searchText');
    const searchFilter = this.registeredFilters.get('searchText');
    if (searchCriteria?.query && searchFilter instanceof SearchTextFilter) {
      filteredCourses = searchFilter.rank(
        filteredCourses,
        searchCriteria.query,
      );
    }

    return filteredCourses;
  }

  /** Like filterCourses(), but skipping the given filters (and not ranking). */
  filterCoursesExcluding(courses: Course[], excludeIds: string[]): Course[] {
    return reconstructCourses(this.run(courses, excludeIds));
  }

  /** Like apply(), but skipping the given filters. */
  applyExcluding(courses: Course[], excludeIds: string[]): FilterableSection[] {
    return this.run(courses, excludeIds);
  }

  getFilterOptions(
    filterId: string,
    courses: Course[],
  ): string[] | FilterOption[] | null {
    switch (filterId) {
      case 'department':
        return this.getDepartmentOptions(courses);
      case 'term':
        return this.getTermOptions(courses);
      default:
        return null;
    }
  }

  private getDepartmentOptions(courses: Course[]): string[] {
    const departments = new Set<string>();
    courses.forEach(course => departments.add(course.departmentAbbr));
    return Array.from(departments).sort();
  }

  private getTermOptions(courses: Course[]): string[] {
    const terms = new Set<string>();
    courses.forEach(course => {
      const sections = getAllSections(course);
      sections.forEach(section => {
        if (section.computedTerm) {
          terms.add(section.computedTerm);
        }
      });
    });
    return Array.from(terms).sort();
  }
}
