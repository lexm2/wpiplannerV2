import { appState } from '../core/state/appState.svelte';
import type { FilterService } from '../services/filtering/FilterService';
import type { Course } from '../types/types';

/**
 * The courses the active filters allow, shared by the course list and the
 * catalog overview so both describe the same result set. Call it while a
 * component initialises: the derived belongs to that component.
 */
export function createCatalogResults(filterService: FilterService): {
  readonly courses: Course[];
} {
  const courses = $derived(
    filterService.filterCourses(
      appState.loadedDepartments.flatMap(d => d.courses),
    ),
  );
  return {
    get courses() {
      return courses;
    },
  };
}
