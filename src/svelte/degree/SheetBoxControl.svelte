<script lang="ts">
  import type { BoxPart, Rect, SheetBox } from '../../types/trackingSheet';
  import type { SheetEntry } from '../../services/degree/sheet/sheetEntries';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import {
    TICK,
    courseWriting,
    statusWords,
    tickWriting,
    writtenKey,
  } from '../../services/degree/sheet/writing';
  import { getInlineSVG } from '../../utils/iconPaths';
  import { courseDrag, draggableCourse } from './courseDrag.svelte';
  import { degreeState } from './degreeState.svelte';
  import { place, textSize } from './sheetGeometry';

  /**
   * One of the sheet's boxes: the course in it, or somewhere to write. Picking
   * up, placing and moving between boxes are PdfSheet's, which finds a box by
   * its data-box-key.
   */
  let {
    box,
    entry,
    outline,
  }: {
    box: SheetBox;
    entry: SheetEntry | undefined;
    /** The whole row: every part of the box. */
    outline: Rect;
  } = $props();

  const PART_NAMES: Record<BoxPart, string> = {
    course: 'course',
    title: 'course title',
    term: 'term',
    grade: 'grade',
  };

  const parts = $derived(Object.entries(box.parts) as [BoxPart, Rect][]);
  const writing = $derived(entry ? courseWriting(entry) : null);
  const holding = $derived(degreeState.held !== null);
  const typed = (part: BoxPart) =>
    degreeState.written[writtenKey(box.key, part)] ?? '';

  /** A part's place inside the row, which is what positions a course's text. */
  const within = ([left, top, width, height]: Rect): Rect => [
    left - outline[0],
    top - outline[1],
    width,
    height,
  ];
</script>

{#if entry && writing}
  <button
    type="button"
    class="sheet-course is-{entry.source}"
    class:is-held={degreeState.held?.key === entry.key}
    class:is-dragged={courseDrag.entryKey === entry.key}
    class:is-tick={box.blank === 'tick'}
    style={place(outline)}
    data-box-key={box.key}
    data-entry-key={entry.key}
    aria-pressed={degreeState.held?.key === entry.key}
    aria-label="{entry.code}, {entry.title}, {statusWords(
      entry,
    )}. In {box.label}"
    title="{entry.code} {entry.title} ({statusWords(entry)})"
    use:draggableCourse={entry.key}
  >
    {#if box.blank === 'tick'}
      {@const code = tickWriting(box, entry)}
      {#if code}
        <span class="sheet-tick-code" style={textSize(code, box.parts.course)}
          >{code}</span
        >
      {:else}
        {@html getInlineSVG('CHECK', 'sheet-tick-mark')}
      {/if}
    {:else}
      {#each parts as [part, rect] (part)}
        <span
          class="sheet-course-text"
          style="{place(within(rect))};{textSize(writing[part], rect)}"
          >{writing[part]}</span
        >
      {/each}
    {/if}
  </button>
{:else if box.blank === 'tick'}
  {@const ticked = typed('course') !== ''}
  <button
    type="button"
    class="sheet-tick"
    role="checkbox"
    aria-checked={ticked}
    aria-label={box.label}
    style={place(box.parts.course)}
    data-box-key={box.key}
    onclick={() => {
      if (!holding)
        degreeSheetService.write(
          writtenKey(box.key, 'course'),
          ticked ? '' : TICK,
        );
    }}
  >
    {#if ticked}{@html getInlineSVG('CHECK', 'sheet-tick-mark')}{/if}
  </button>
{:else}
  {#each parts as [part, rect] (part)}
    <input
      type="text"
      class="sheet-line"
      autocomplete="off"
      spellcheck="false"
      aria-label="{box.label}, {PART_NAMES[part]}"
      style="{place(rect)};{textSize(typed(part), rect)}"
      value={typed(part)}
      readonly={holding}
      tabindex={holding && part !== 'course' ? -1 : 0}
      data-box-key={box.key}
      onchange={e =>
        degreeSheetService.write(
          writtenKey(box.key, part),
          e.currentTarget.value.trim(),
        )}
    />
  {/each}
{/if}
