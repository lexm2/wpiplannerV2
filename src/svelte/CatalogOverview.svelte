<script lang="ts">
  import EmptyState from './ui/EmptyState.svelte';
  import type { Course } from '../types/types';
  import { getAllSections } from '../utils/courseUtils';
  import { TERM_ORDER, termName } from '../utils/typeGuards';

  let { courses }: { courses: Course[] } = $props();

  // A course with multiple sections in a term counts only once.
  const terms = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const course of courses) {
      const offered = new Set(getAllSections(course).map(s => s.computedTerm));
      for (const term of offered) {
        if (term) counts.set(term, (counts.get(term) ?? 0) + 1);
      }
    }
    return TERM_ORDER.map(term => ({
      label: termName(term),
      count: counts.get(term) ?? 0,
    }));
  });
  const peak = $derived(Math.max(1, ...terms.map(t => t.count)));
</script>

<section class="overview">
  <EmptyState icon="BOOKS" title="Explore the catalog">
    Choose a course to see meeting times, instructors and open seats.
  </EmptyState>
  <div class="chart">
    <h3>Courses by term</h3>
    {#each terms as term (term.label)}
      <div class="row">
        {term.label}
        <span class="track"
          ><span style:width={(term.count / peak) * 100 + '%'}></span></span
        >
        <b>{term.count.toLocaleString()}</b>
      </div>
    {/each}
    <small>Based on your filters. A course can appear in several terms.</small>
  </div>
</section>

<style>
  .overview {
    max-width: 26rem;
    margin: clamp(1rem, 6vh, 5rem) auto;
  }
  .chart {
    margin-top: var(--space-8);
    border-top: 1px solid var(--color-border);
    padding-top: 1.25rem;
  }
  h3 {
    font-weight: var(--font-weight-bold);
    font-size: var(--font-size-section);
    margin: 0 0 var(--space-3);
  }
  .row {
    display: grid;
    grid-template-columns: 6.25rem 1fr 3rem;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-detail);
    margin: var(--space-2) 0;
  }
  b {
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-weight: var(--font-weight-bold);
  }
  .track,
  .track span {
    display: block;
    height: 0.5rem;
    background: color-mix(
      in srgb,
      var(--color-text) 12%,
      var(--color-background-alt)
    );
    border-radius: var(--radius-card);
  }
  .track span {
    background: var(--color-primary);
  }
  @media (prefers-reduced-motion: no-preference) {
    .track span {
      transition: width var(--motion-standard) ease-out;
    }
  }
  small {
    color: var(--color-text-secondary);
    font-size: var(--font-size-caption);
    display: block;
    margin-top: var(--space-4);
    line-height: 1.4;
  }
</style>
