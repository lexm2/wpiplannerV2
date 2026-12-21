<script lang="ts">
  import { degreePlanService } from '../../services/degree/degreePlanService';
  import type { TrackingSheet } from '../../types/trackingSheet';
  import { degreeState } from './degreeState.svelte';
  import { courseDrag } from './courseDrag.svelte';
  import { LIST } from '../../services/degree/sheet/fillSheet';
  import { listStacked } from '../phoneLayout.svelte';
  import { cancelHold, takeOff } from './placing';

  /**
   * One line over the sheet that says what is going on: the course in hand,
   * the empty box the student is in, or how to start. Always there, so the
   * sheet never shifts under a pointer on its way to a box.
   */
  let { sheet }: { sheet: TrackingSheet } = $props();

  const held = $derived(degreeState.held);
  const destination = $derived(
    courseDrag.target && sheet.boxes.find(b => b.key === courseDrag.target),
  );
  const onSheet = $derived(!!held && degreeState.boxOf.has(held.key));
  const box = $derived(degreeState.focusedBox);

  const courses = (n: number) => `${n} course${n === 1 ? '' : 's'}`;
  const autofilled = $derived.by(() => {
    const placed = degreeState.autofilled;
    if (placed === null) return null;
    const left = degreeState.fill?.list.length ?? 0;
    if (!placed)
      return `No course on the list has one certain spot. ${courses(left)} left for you to place.`;
    return left
      ? `Placed ${courses(placed)}, ${left} left for you to place.`
      : `Placed ${courses(placed)}. Every course is on the sheet.`;
  });
</script>

<div class="sheet-status" class:is-holding={held}>
  <p class="sheet-status-text" role="status">
    {#if courseDrag.entryKey}
      {#if courseDrag.target === LIST}
        Release to return to the list
      {:else if destination}
        <strong>Drop here</strong> {destination.label}
      {:else}
        Drag over a box to place the course
      {/if}
    {:else if held}
      <strong>{held.code}</strong>
      {#if !listStacked.current}{onSheet
          ? 'Choose the box to move it to.'
          : 'Choose a box for it.'}{:else if !onSheet}Tap a box to place it.{/if}
    {:else if box}
      {box.label}
    {:else if autofilled}
      {autofilled}
    {:else if listStacked.current}
      Drag a course to a box, or tap a course then a box.
    {:else}
      Drag a course onto any box, or select the course and then the box. You can
      also type in the boxes.
    {/if}
  </p>
  {#if held}
    <button
      type="button"
      class="sheet-status-btn"
      onclick={() => degreePlanService.openCourse(held.code, held.year)}
      >Course details</button
    >
    {#if onSheet}
      <button
        type="button"
        class="sheet-status-btn"
        onclick={() => takeOff(held.key, false)}>Take off sheet</button
      >
    {/if}
    <button type="button" class="sheet-status-btn" onclick={cancelHold}
      >Cancel</button
    >
  {:else if box && degreePlanService.canBrowse(box)}
    <button
      type="button"
      class="sheet-status-btn"
      onclick={() => degreePlanService.browseForBox(sheet, box)}
      >Find courses</button
    >
  {/if}
</div>
