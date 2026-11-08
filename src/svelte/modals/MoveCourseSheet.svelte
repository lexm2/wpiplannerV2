<script lang="ts">
  import Modal from './Modal.svelte';
  import CloseButton from '../ui/CloseButton.svelte';
  import { degreeState } from '../degree/degreeState.svelte';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import { degreePlanService } from '../../services/degree/degreePlanService';
  import {
    bestEmptySlot,
    hasFittingEmptySlot,
  } from '../../services/degree/sheet/sectionSlots';
  import { entryControl, refocusAfter } from '../degree/focusHelpers';

  /**
   * Placing a course on a phone. Touch can't drag a course (a finger on one
   * scrolls the page), and the Place popup had no room to open, so tapping a
   * course opens this sheet instead: every section it could go in, each with
   * the progress it would feed, plus taking it back out and its catalog entry.
   */
  let { onRequestClose }: { onRequestClose: () => void } = $props();

  const entryKey = $derived(degreeState.moving);
  const entry = $derived(
    entryKey ? degreeState.entryByKey.get(entryKey) : undefined,
  );
  const slotKey = $derived(
    entryKey ? degreeSheetService.slotOf(entryKey) : null,
  );
  const pinned = $derived(
    entryKey ? degreeState.pins[entryKey] !== undefined : false,
  );

  const sections = $derived.by(() => {
    const sheet = degreeState.activeSheet;
    const fill = degreeState.fill;
    const refs = degreeState.slotRefs;
    if (!sheet || !fill || !refs || !entry) return [];
    return sheet.sections.flatMap(section => {
      const slots = refs.get(section.id);
      if (!slots?.length) return [];
      const current = slotKey !== null && slots.some(r => r.key === slotKey);
      const open = bestEmptySlot(slots, fill.placed, entry) !== null;
      return [
        {
          section,
          progress: fill.progress[section.id],
          current,
          full: !open,
          fits: open && hasFittingEmptySlot(slots, fill.placed, entry),
        },
      ];
    });
  });

  /**
   * The sheet was opened from the course's own row, which moves or goes away
   * with the placement, so the modal has nothing to hand focus back to. Land on
   * the course where it is now, else the first course still waiting.
   */
  function refocus(key: string): void {
    void refocusAfter(
      () => entryControl(key, '.assign-menu-trigger'),
      () => entryControl(key, '.course-tile-code'),
      () =>
        document.querySelector<HTMLElement>(
          '#degree-to-place .degree-to-place-row',
        ),
      () => document.getElementById('degree-summary-more-btn'),
    );
  }

  function place(sectionId: string): void {
    onRequestClose();
    if (entryKey) {
      degreeSheetService.placeInSection(entryKey, sectionId);
      refocus(entryKey);
    }
  }

  function remove(): void {
    onRequestClose();
    if (entryKey) {
      degreeSheetService.sendToRail(entryKey);
      refocus(entryKey);
    }
  }

  function unpin(): void {
    onRequestClose();
    if (entryKey) {
      degreeSheetService.unpin(entryKey);
      refocus(entryKey);
    }
  }

  function details(): void {
    onRequestClose();
    if (entry) degreePlanService.openCourse(entry.code, entry.year);
  }
</script>

<Modal
  typeId="move-course"
  title={entry ? `Place ${entry.code}` : 'Place course'}
  extraClass="move-sheet-modal"
  dialogClass="move-sheet"
  {onRequestClose}
>
  {#snippet header(close)}
    <div class="modal-header move-sheet-header">
      <div class="move-sheet-course">
        <span class="course-tile-code">{entry?.code}</span>
        <span class="move-sheet-title">{entry?.title}</span>
      </div>
      <CloseButton onclick={close} />
    </div>
  {/snippet}

  <div class="move-sheet-body">
    <h3 class="move-sheet-label">{slotKey ? 'Move to' : 'Place in'}</h3>
    <div class="move-sheet-sections">
      {#each sections as item (item.section.id)}
        <button
          type="button"
          class="move-sheet-section"
          class:is-current={item.current}
          class:fits={item.fits}
          disabled={item.full}
          aria-current={item.current ? 'true' : undefined}
          onclick={() => place(item.section.id)}
        >
          <span class="move-sheet-section-name">{item.section.title}</span>
          <span class="move-sheet-section-meta">
            {#if item.current}
              Here now
            {:else if item.full}
              Full
            {:else if item.fits}
              Has a slot it fits
            {/if}
            {#if item.progress}
              {#if item.current || item.full || item.fits}&middot;{/if}
              {item.progress.filledSlots} of {item.progress.totalSlots}
            {/if}
          </span>
        </button>
      {:else}
        <p class="empty-state">No sections to place in.</p>
      {/each}
    </div>
  </div>

  <div class="move-sheet-actions">
    {#if slotKey}
      <button
        type="button"
        class="btn btn-secondary move-sheet-remove"
        onclick={remove}>Back to To place</button
      >
    {/if}
    {#if pinned && entry && entry.source !== 'schedule'}
      <button type="button" class="btn btn-secondary" onclick={unpin}
        >Let Workday place it</button
      >
    {/if}
    <button type="button" class="btn btn-secondary" onclick={details}
      >Course details</button
    >
  </div>
</Modal>
