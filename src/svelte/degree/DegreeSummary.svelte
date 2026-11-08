<script lang="ts">
  import { degreeState } from './degreeState.svelte';
  import { phoneLayout } from '../phoneLayout.svelte';
  import { getInlineSVG } from '../../utils/iconPaths';
  import { slideFade } from '../transitions';

  const record = $derived(degreeState.record);
  const fill = $derived(degreeState.fill);

  /** Credits on the sheet by how far along the course is, and the slots they fill. */
  const totals = $derived.by(() => {
    let total = 0;
    let slotsTotal = 0;
    let slotsFilled = 0;
    for (const p of Object.values(fill?.progress ?? {})) {
      total += p.totalCredits;
      slotsTotal += p.totalSlots;
      slotsFilled += p.filledSlots;
    }
    let completed = 0;
    let inProgress = 0;
    let scheduled = 0;
    for (const { entry } of Object.values(fill?.placed ?? {})) {
      if (entry.source === 'schedule') scheduled += entry.credits;
      else if (entry.source === 'in_progress') inProgress += entry.credits;
      else completed += entry.credits;
    }
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      total: round(total),
      completed: round(completed),
      inProgress: round(inProgress),
      scheduled: round(scheduled),
      slotsTotal,
      slotsFilled,
    };
  });

  const pct = (credits: number): number =>
    totals.total > 0
      ? Math.min(100, Math.round((credits / totals.total) * 100))
      : 0;

  // The bar's three parts, in the legend's colours: completed, in progress, and
  // scheduled - each clamped to what is left of the bar.
  const segments = $derived.by(() => {
    if (totals.total <= 0) return null;
    const earned = Math.min(totals.completed / totals.total, 1);
    const inProgress = Math.min(totals.inProgress / totals.total, 1 - earned);
    const planned = Math.min(
      totals.scheduled / totals.total,
      1 - earned - inProgress,
    );
    return { earned, inProgress, planned };
  });

  const progressLabel = $derived.by(() => {
    let label = `${pct(totals.completed)}% of ${totals.total} credits`;
    let shown = pct(totals.completed);
    const withInProgress = pct(totals.completed + totals.inProgress);
    if (withInProgress > shown) {
      label += ` · ${withInProgress}% with in progress`;
      shown = withInProgress;
    }
    const withSchedule = pct(
      totals.completed + totals.inProgress + totals.scheduled,
    );
    if (withSchedule > shown) label += ` · ${withSchedule}% with schedule`;
    return label;
  });

  // On a phone the card folds to its progress with the stats a tap away.
  let statsOpen = $state(false);
</script>

{#snippet bar(extra: string)}
  <div
    class="degree-progress-bar {extra}"
    role="img"
    aria-label={progressLabel}
  >
    <div
      class="degree-progress-seg seg-earned"
      style:width="{(segments?.earned ?? 0) * 100}%"
    ></div>
    <div
      class="degree-progress-seg seg-planned"
      style:width="{(segments?.inProgress ?? 0) * 100}%"
    ></div>
    <div
      class="degree-progress-seg seg-schedule"
      style:width="{(segments?.planned ?? 0) * 100}%"
    ></div>
  </div>
{/snippet}

{#snippet stats()}
  <div class="degree-credit-stats">
    <div class="degree-stat">
      <span class="degree-stat-value">{totals.completed}</span><span
        class="degree-stat-label">Credits completed</span
      >
    </div>
    <div class="degree-stat">
      <span class="degree-stat-value">{totals.inProgress}</span><span
        class="degree-stat-label">Credits in progress</span
      >
    </div>
    <div class="degree-stat">
      <span class="degree-stat-value">{totals.scheduled}</span><span
        class="degree-stat-label">Credits scheduled</span
      >
    </div>
    <div class="degree-stat">
      <span class="degree-stat-value"
        >{totals.slotsFilled} of {totals.slotsTotal}</span
      ><span class="degree-stat-label">Slots filled</span>
    </div>
  </div>
  {#if record}
    <p class="degree-workday-line">
      Workday counts {record.credits.earned}
      {#if record.credits.required}of {record.credits.required}{/if} credits earned,
      {record.credits.inProgress} in progress, {record.credits.transfer} transfer.
    </p>
  {/if}
{/snippet}

{#if phoneLayout.current}
  <section class="degree-summary degree-summary-compact" aria-label="Progress">
    <button
      type="button"
      class="degree-summary-toggle"
      aria-expanded={statsOpen}
      onclick={() => (statsOpen = !statsOpen)}
    >
      <span class="degree-summary-title">Progress</span>
      <span class="degree-summary-pct">
        {pct(totals.completed)}% of {totals.total} cr
        {@html getInlineSVG('CHEVRON_DOWN', 'degree-summary-chevron')}
      </span>
    </button>
    {#if segments}
      {@render bar('degree-summary-bar')}
    {/if}
    {#if statsOpen}
      <div transition:slideFade={{ duration: 180 }}>
        {@render stats()}
      </div>
    {/if}
  </section>
{:else}
  <section class="degree-summary" aria-label="Progress">
    {#if segments}
      <div class="degree-progress">
        {@render bar('')}
        <span class="degree-progress-label">{progressLabel}</span>
      </div>
    {/if}
    {@render stats()}
  </section>
{/if}
