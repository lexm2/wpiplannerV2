<script lang="ts">
  import FilterSection from './FilterSection.svelte';
  import type { FilterService } from '../../services/filtering/FilterService';
  import type { Course } from '../../types/types';
  import { getAllSections } from '../../utils/courseUtils';
  import type { AcademicTerm } from '../../types/schedule';
  import type { TermFilterCriteria } from '../../types/filters';

  let {
    filterService,
    allCourses,
  }: { filterService: FilterService; allCourses: Course[] } = $props();

  const terms = $derived(
    [
      ...new Set(
        allCourses.flatMap(c => getAllSections(c).map(s => s.computedTerm)),
      ),
    ]
      .filter(t => !!t)
      .sort(),
  );

  const activeTerms = $derived<AcademicTerm[]>(
    filterService.getCriteria<TermFilterCriteria>('term')?.terms ?? [],
  );

  function toggleTerm(term: AcademicTerm, checked: boolean): void {
    const others = activeTerms.filter(t => t !== term);
    const next = checked ? [...others, term] : others;
    if (next.length > 0) filterService.addFilter('term', { terms: next });
    else filterService.removeFilter('term');
  }
</script>

<FilterSection title="Terms">
  <div class="filter-term-row">
    {#each terms as term (term)}
      <label class="filter-term-label" data-term-option={term}>
        <input
          type="checkbox"
          class="filter-toggle filter-toggle--compact"
          data-filter="term"
          value={term}
          checked={activeTerms.includes(term)}
          onchange={e => toggleTerm(term, e.currentTarget.checked)}
        />
        <span class="filter-term-text">{term}</span>
      </label>
    {/each}
  </div>
</FilterSection>
