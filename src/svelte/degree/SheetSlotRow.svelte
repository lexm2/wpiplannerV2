<script lang="ts">
  import type { SheetEntry } from '../../services/degree/sheet/sheetEntries';
  import {
    effectiveAccepts,
    entryFits,
    hasRule,
    type SheetSlotRef,
  } from '../../services/degree/sheet/sheetAccepts';
  import {
    filledSlotName,
    gradeLabel,
    mismatchText,
  } from '../../services/degree/sheet/sheetFormat';
  import { degreePlanService } from '../../services/degree/degreePlanService';
  import { getInlineSVG } from '../../utils/iconPaths';
  import { degreeState } from './degreeState.svelte';
  import AssignMenu from './AssignMenu.svelte';
  import { courseDrag, draggableCourse } from './courseDrag.svelte';
  import { placesBySheet } from '../phoneLayout.svelte';

  let {
    refSlot,
    entry,
  }: {
    refSlot: SheetSlotRef;
    /** What sits in the slot, or null while it is empty. */
    entry: SheetEntry | null;
  } = $props();

  const slot = $derived(refSlot.slot);
  const accepts = $derived(effectiveAccepts(refSlot.section, slot));
  const canBrowse = $derived(degreePlanService.canBrowse(refSlot));
  const mismatch = $derived(
    entry !== null && hasRule(accepts) && !entryFits(entry, accepts),
  );
  const dragOver = $derived(
    courseDrag.entryKey !== null && courseDrag.target === refSlot.key,
  );
  const browseLabel = $derived(
    `Find courses for ${slot.n ? `slot ${slot.n}` : 'this slot'}${slot.hint ? `: ${slot.hint}` : ''}`,
  );
  const name = $derived(entry ? filledSlotName(slot, entry) : undefined);
  const hintTitle = $derived(slot.hint ?? undefined);

  function browse(): void {
    const sheet = degreeState.activeSheet;
    if (sheet) degreePlanService.browseForSlot(sheet, refSlot);
  }
</script>

<li
  class="sheet-slot"
  class:is-filled={entry !== null}
  class:is-schedule={entry?.source === 'schedule'}
  class:is-progress={entry?.source === 'in_progress'}
  class:is-transfer={entry?.source === 'transfer'}
  class:drag-over={dragOver}
  data-slot-key={refSlot.key}
  data-entry-key={entry?.key}
  aria-label={name}
  title={entry ? hintTitle : undefined}
>
  <span class="sheet-slot-n">{slot.n ?? ''}</span>

  {#if entry}
    <div class="sheet-slot-course">
      <div
        class="course-tile course-tile-draggable"
        use:draggableCourse={{ entryKey: entry.key, from: refSlot.key }}
        title={placesBySheet() ? undefined : 'Drag to another slot'}
      >
        <button
          type="button"
          class="course-tile-code"
          onclick={() => degreePlanService.openCourse(entry.code, entry.year)}
          >{entry.code}</button
        >
        <span class="course-tile-title">{entry.title}</span>
        {#if mismatch}
          <span
            class="sheet-slot-warn"
            role="img"
            aria-label={mismatchText(slot)}
            title={mismatchText(slot)}
            >{@html getInlineSVG('ALERT_CIRCLE', 'sheet-slot-warn-icon')}</span
          >
        {/if}
        <AssignMenu entryKey={entry.key} label="Move {entry.code}" compact />
      </div>
    </div>
    <span class="sheet-slot-term">{entry.termLabel ?? ''}</span>
    <span class="sheet-slot-grade">
      {#if entry.source === 'transfer'}<abbr
          class="sheet-slot-tr"
          title="Transfer credit">TR</abbr
        >{/if}{gradeLabel(entry)}
    </span>
  {:else}
    <div class="sheet-slot-course">
      <span class="sheet-slot-hint">{slot.hint ?? ''}</span>
      {#if canBrowse}
        <button
          type="button"
          class="sheet-slot-browse"
          aria-label={browseLabel}
          title={browseLabel}
          onclick={browse}
          >{@html getInlineSVG('SEARCH', 'sheet-slot-browse-icon')}</button
        >
      {/if}
    </div>
    <span class="sheet-slot-term is-hint">{slot.termHint ?? ''}</span>
    <span class="sheet-slot-grade"></span>
  {/if}
  <span class="sheet-slot-units">{slot.unitsLabel}</span>
</li>
