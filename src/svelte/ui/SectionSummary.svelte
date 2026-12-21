<script lang="ts">
  import { getInlineSVG } from '../../utils/iconPaths';
  import type { Section } from '../../types/types';
  import { distinctMeetings } from '../../utils/sectionDisplay';
  import MeetingTime from './MeetingTime.svelte';
  import SeatAvailability from './SeatAvailability.svelte';
  import SectionInstructors from './SectionInstructors.svelte';

  // When a section meets, who teaches it and whether it has room. An interest
  // list is a placeholder, so it has neither a time nor an instructor.
  let {
    section,
    kind,
    selected = false,
  }: { section: Section; kind?: string; selected?: boolean } = $props();
</script>

<div class="section-summary">
  <div class="heading">
    <h4>{section.number}</h4>
    {#if kind && !section.isInterestList}<span>{kind}</span>{/if}
    {#if selected}<span class="selected"
        >{@html getInlineSVG('CHECK')} Selected</span
      >{/if}
    <span class="crn">CRN: {section.crn}</span>
  </div>
  {#if !section.isInterestList}
    {#each distinctMeetings(section) as period, i (i)}
      <MeetingTime {period} />
    {:else}
      <span>Meeting time TBA</span>
    {/each}
    <SectionInstructors {section} />
  {/if}
  <SeatAvailability {section} />
</div>

<style>
  .section-summary {
    display: grid;
    gap: var(--section-summary-gap, var(--space-2));
    font-size: var(--font-size-detail);
  }
  .heading {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    color: var(--color-text-secondary);
    font-size: var(--font-size-caption);
  }
  h4 {
    font: var(--font-weight-bold) var(--font-size-card) var(--font-family-mono);
    color: var(--color-text);
  }
  .selected {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: 2px var(--space-2);
    /* Takes back the padding's height, so selecting a card doesn't push down
       what's below. */
    margin-block: -2px;
    color: var(--color-text-inverse);
    background: var(--color-primary);
    border-radius: var(--radius-small);
  }
  .selected :global(svg) {
    width: var(--icon-small);
    height: var(--icon-small);
  }
  .crn {
    margin-left: auto;
  }
</style>
