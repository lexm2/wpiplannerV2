<script lang="ts">
  import { degreePlanService } from '../../services/degree/degreePlanService';
  import type { TrackingSheet } from '../../types/trackingSheet';
  import { degreeState } from './degreeState.svelte';
  import { cancelHold, takeOff } from './placing';

  /**
   * One line over the sheet that says what is going on: the course in hand,
   * the empty box the student is in, or how to start. Always there, so the
   * sheet never shifts under a pointer on its way to a box.
   */
  let { sheet }: { sheet: TrackingSheet } = $props();

  const held = $derived(degreeState.held);
  const onSheet = $derived(!!held && degreeState.boxOf.has(held.key));
  const box = $derived(degreeState.focusedBox);
</script>

<div class="sheet-status" class:is-holding={held}>
  <p class="sheet-status-text" role="status">
    {#if held}
      <strong>{held.code}</strong>
      {onSheet ? 'Choose the box to move it to.' : 'Choose a box for it.'}
    {:else if box}
      {box.label}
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
