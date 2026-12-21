<script lang="ts">
  import Button from './ui/Button.svelte';
  import IconButton from './ui/IconButton.svelte';
  import { appState } from '../core/state/appState.svelte';
  import { getInlineSVG } from '../utils/iconPaths';
  import { showAppError } from '../services/ui/uiState.svelte';
  import { logger } from '../utils/logger';
  import type { AutoScheduleOrchestrator } from '../services/scheduling/AutoScheduleOrchestrator';

  let {
    autoScheduleOrchestrator,
    onOpenAutoSchedule,
  }: {
    autoScheduleOrchestrator: AutoScheduleOrchestrator;
    onOpenAutoSchedule: () => void;
  } = $props();

  // The orchestrator publishes its result count + applied index to these runes
  // on every transition (generate / navigate / reset / selection-invalidation),
  // so the footer's nav + progress bar stay in sync on their own.
  const generatedCount = $derived(appState.autoScheduleCount);
  const currentIndex = $derived(appState.autoScheduleIndex);
  const hasSchedules = $derived(generatedCount > 0);
  // No second run while one is in flight (the grid shows its overlay).
  const generating = $derived(appState.scheduleGenerating);
  const progressPct = $derived(
    hasSchedules ? ((currentIndex + 1) / generatedCount) * 100 : 0,
  );

  // Nav re-applies the schedule at the new index via batchSetSelectedComponents,
  // which updates appState.selectedCourses - the declarative grid reacts on its
  // own, and the orchestrator publishes appState.autoScheduleIndex so this
  // footer's progress updates too. No after-navigate callback needed.
  // One step at a time: a second click while the first is still applying
  // would race it. Guarded here rather than by disabling the button, which
  // would drop keyboard focus on every step.
  let navigating = $state(false);
  async function navigate(direction: -1 | 1): Promise<void> {
    if (navigating || generating) return;
    navigating = true;
    try {
      await autoScheduleOrchestrator.navigateSchedule(direction);
    } catch (error) {
      logger.error('Failed to navigate schedules:', error);
      showAppError('Failed to switch schedules. Please try again.');
    } finally {
      navigating = false;
    }
  }
  // After Generate the modal closes and the button that opened it is replaced
  // by the result bar, which would leave focus on <body>. Only a run that
  // started here moves focus: coming back to the page with old results must not.
  let nextBtn = $state<HTMLButtonElement>();
  let awaitingResults = false;
  $effect(() => {
    if (generating || !hasSchedules) {
      awaitingResults = true;
      return;
    }
    if (!awaitingResults) return;
    awaitingResults = false;
    const active = document.activeElement;
    if (!active || active === document.body) nextBtn?.focus();
  });

  const prev = (): Promise<void> => navigate(-1);
  const next = (): Promise<void> => navigate(1);
</script>

<div class="schedule-footer-row">
  <!-- Always mounted so a screen reader is already watching when the first
       result arrives; the wrapped text is also the visible "N of M". -->
  <div
    class="schedule-result-status"
    role="status"
    aria-live="polite"
    hidden={!hasSchedules}
  >
    {#if hasSchedules}Schedule {currentIndex + 1} of {generatedCount}{/if}
  </div>
  {#if !hasSchedules}
    <Button
      id="auto-schedule-btn"
      variant="primary"
      icon="WAND"
      class="auto-schedule-btn"
      title="Automatically generate a schedule"
      aria-label="Auto-generate schedule"
      disabled={generating}
      onclick={onOpenAutoSchedule}>Auto-Schedule</Button
    >
  {:else}
    <div class="schedule-nav-buttons">
      <IconButton
        icon="CHEVRON_LEFT"
        label="Previous schedule"
        class="schedule-nav-btn"
        disabled={generating}
        onclick={prev}
      />
      <IconButton
        icon="ADJUSTMENTS_HORIZONTAL"
        label="Restart auto-schedule"
        class="schedule-nav-btn"
        disabled={generating}
        onclick={onOpenAutoSchedule}
      />
      <!-- Native, as the effect above needs the element to focus it. -->
      <button
        type="button"
        class="btn icon-action schedule-nav-btn"
        title="Next schedule"
        aria-label="Next schedule"
        bind:this={nextBtn}
        disabled={generating}
        onclick={next}>{@html getInlineSVG('CHEVRON_RIGHT')}</button
      >
    </div>
  {/if}
</div>
{#if hasSchedules}
  <div class="schedule-progress-track" aria-hidden="true">
    <div class="schedule-progress-bar" style:width={`${progressPct}%`}></div>
  </div>
{/if}
