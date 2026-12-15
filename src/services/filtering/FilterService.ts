import { SvelteMap } from 'svelte/reactivity';
import { Course } from '../../types/types';
import { ActiveFilter, SearchTextFilterCriteria } from '../../types/filters';
import {
  SectionBasedFilter,
  acceptsCriteria,
  applyFilters,
  flattenCoursesToSections,
  reconstructCourses,
} from '../../core/filtering/SectionFilterPipeline';
import { SearchTextFilter } from '../../core/filtering/filters/SearchTextFilter';
import { FilterableSection } from '../../types/filterableUnit';
import { logger } from '../../utils/logger';
import { countActiveFilters } from './advancedFilterCount';

export class FilterService {
  private active = new SvelteMap<string, ActiveFilter>();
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
    this.active.set(filterId, {
      id: filterId,
      name: filter.name,
      criteria,
      displayValue,
    });
    return true;
  }

  removeFilter(filterId: string): boolean {
    return this.active.delete(filterId);
  }

  resetFilters(year?: number): void {
    this.active.clear();
    if (year !== undefined) {
      this.addFilter('academicYear', { year });
    }
  }

  hasFilter(filterId: string): boolean {
    return this.active.has(filterId);
  }

  getActiveFilters(): ActiveFilter[] {
    return Array.from(this.active.values());
  }

  /**
   * Reactive, typed accessor for a single filter's criteria. Reads the
   * SvelteMap, so it stays reactive inside
   * `$derived`/templates.
   */
  getCriteria<T>(filterId: string): T | undefined {
    return this.active.get(filterId)?.criteria as T | undefined;
  }

  /** Filters the student set; the default academic year is not counted. */
  getFilterCount(scheduleYear: number | undefined): number {
    return countActiveFilters(this.getActiveFilters(), scheduleYear);
  }

  isEmpty(): boolean {
    return this.active.size === 0;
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
}
