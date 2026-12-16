<script lang="ts">
  import type { Section } from '../../types/types';
  import { isUncapped, seatStatus } from '../../utils/seats';
  import { seatsLabel } from '../../utils/courseUtils';

  let { section }: { section: Section } = $props();
  const status = $derived(seatStatus([section]));
  const available = $derived(section.seatsAvailable);
  const enrolled = $derived(Math.max(0, section.seats - available));
</script>

<div class="availability" data-full={status === 'full'}>
  {#if status === 'interest'}
    <span>Interest list</span>
  {:else if section.seats <= 0}
    <span>Seats: {seatsLabel(section)}</span>
  {:else if isUncapped(section)}
    <strong>No seat limit</strong>
  {:else}
    <div class="summary">
      <strong>
        {#if status === 'full'}Full{:else}{available}
          {available === 1 ? 'seat' : 'seats'} open{/if}
      </strong>
      <span>{enrolled} / {section.seats} enrolled</span>
    </div>
    <!-- Over-enrollment stays visible in the count while the bar stops at capacity. -->
    <meter
      min="0"
      max={section.seats}
      value={Math.min(section.seats, enrolled)}
      data-full={status === 'full'}
      aria-label="Seats taken"
      aria-valuetext="{enrolled} enrolled, {section.seats} total seats"
    ></meter>
  {/if}
  {#if section.actualWaitlist > 0 || (status === 'full' && section.maxWaitlist > 0)}
    <span>Waitlist: {section.actualWaitlist} / {section.maxWaitlist}</span>
  {/if}
</div>

<style>
  .availability {
    --fill: var(--color-success);
    --track: color-mix(in srgb, var(--color-text) 16%, var(--color-surface));
    display: grid;
    gap: var(--space-1);
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    font-size: var(--font-size-caption);
    color: var(--color-text);
  }
  .availability[data-full='true'] {
    --fill: var(--color-full, var(--color-primary));
  }
  .summary span {
    color: var(--color-text-secondary);
  }
  .summary {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.15rem var(--space-3);
  }
  strong {
    font-size: var(--font-size-detail);
    font-weight: var(--font-weight-bold);
  }
  meter {
    appearance: none;
    display: block;
    width: 100%;
    min-width: 0;
    height: 0.375rem;
    border-radius: 1rem;
    overflow: hidden;
    border: 0;
    background: var(--track);
  }
  meter::-moz-meter-bar {
    background: var(--fill);
  }
  meter::-webkit-meter-bar {
    height: 100%;
    border: 0;
    background: var(--track);
  }
  meter::-webkit-meter-optimum-value {
    background: var(--fill);
  }
</style>
