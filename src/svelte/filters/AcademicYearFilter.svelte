<script lang="ts">
  import SegmentButton from '../ui/SegmentButton.svelte';
  import ModalSection from '../modals/ModalSection.svelte';
  import type { FilterService } from '../../services/filtering/FilterService';
  import type { Course } from '../../types/types';
  import type { AcademicYearFilterCriteria } from '../../types/filters';

  let {
    filterService,
    allCourses,
  }: {
    filterService: FilterService;
    allCourses: Course[];
  } = $props();

  const years = $derived(
    [
      ...new Set(
        allCourses.map(c => c.academicYear).filter(Boolean) as number[],
      ),
    ].sort((a, b) => a - b),
  );

  const currentYear = $derived<number | 'all'>(
    filterService.getCriteria<AcademicYearFilterCriteria>('academicYear')
      ?.year ?? 'all',
  );

  // The year filter only filters: a schedule's own year is the academic year it
  // targets, so choosing a year to browse must not rewrite it.
  function setYear(year: number | 'all'): void {
    if (year === 'all') filterService.removeFilter('academicYear');
    else filterService.addFilter('academicYear', { year });
  }
</script>

{#if years.length > 1}
  <ModalSection title="Academic Year">
    <div class="filter-segmented-control">
      <SegmentButton
        selected={currentYear === 'all'}
        onclick={() => setYear('all')}>All</SegmentButton
      >
      {#each years as y (y)}
        <SegmentButton selected={currentYear === y} onclick={() => setYear(y)}
          >{y}-{y + 1}</SegmentButton
        >
      {/each}
    </div>
  </ModalSection>
{/if}
