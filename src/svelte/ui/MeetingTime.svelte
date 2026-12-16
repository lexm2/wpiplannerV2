<script lang="ts">
  import { DayOfWeek, type Period } from '../../types/types';
  import { getInlineSVG } from '../../utils/iconPaths';
  import { isAsyncPeriod } from '../../utils/sectionDisplay';
  import { TimeUtils } from '../../utils/timeUtils';

  // When and where one period meets.
  let { period }: { period: Period } = $props();
  const days = $derived(
    TimeUtils.DAYS_ORDER.filter(day => period.days.has(day)),
  );
  const names = $derived(days.map(day => TimeUtils.getDayName(day)).join(', '));
</script>

<div>
  {#if isAsyncPeriod(period)}
    <div class="meeting">{@html getInlineSVG('CLOCK')} Asynchronous</div>
  {:else}
    <div class="meeting">
      {#if days.length}
        <span class="week" role="img" aria-label={names} title={names}>
          {#each TimeUtils.DAYS_ORDER as day (day)}
            {#if (day !== DayOfWeek.SATURDAY && day !== DayOfWeek.SUNDAY) || period.days.has(day)}
              <span data-meets={period.days.has(day)}>{day}</span>
            {/if}
          {/each}
        </span>
      {:else}
        <span>Days TBA</span>
      {/if}
      <span>{period.startTime.displayTime} – {period.endTime.displayTime}</span>
    </div>
    <div class="location">{period.location || 'TBA'}</div>
  {/if}
</div>

<style>
  .meeting {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    font-size: var(--font-size-detail);
    font-weight: var(--font-weight-medium);
    color: var(--color-text);
    font-variant-numeric: tabular-nums;
  }
  .meeting :global(svg) {
    width: var(--icon-small);
    height: var(--icon-small);
  }
  .location {
    margin-top: var(--space-1);
    font-size: var(--font-size-caption);
    color: var(--color-text-secondary);
  }
  .week {
    display: flex;
    gap: var(--space-1);
  }
  .week span {
    display: grid;
    place-items: center;
    width: 1.4rem;
    height: 1.4rem;
    border-radius: var(--radius-small);
    background: color-mix(in srgb, var(--color-text) 7%, transparent);
    color: var(--color-text-secondary);
    font-weight: var(--font-weight-bold);
    font-size: var(--font-size-caption);
  }
  .week [data-meets='true'] {
    color: var(--color-text-inverse);
    background: var(--color-primary);
  }
</style>
