<script lang="ts">
  import type { TrackingSheet } from '../../types/trackingSheet';
  import {
    balanceColumns,
    columnCount,
    layoutSheet,
  } from '../../services/degree/sheet/sheetLayout';
  import SheetSection from './SheetSection.svelte';

  let { sheet }: { sheet: TrackingSheet } = $props();

  const layout = $derived(layoutSheet(sheet));

  let width = $state(0);
  const rootPx = parseFloat(
    getComputedStyle(document.documentElement).fontSize,
  );
  const columns = $derived(
    balanceColumns(layout.blocks, columnCount(width / (rootPx || 16))),
  );
</script>

<div
  class="sheet-flow"
  bind:clientWidth={width}
  style:--sheet-columns={columns.length}
>
  {#each columns as column, c (c)}
    <div class="sheet-col">
      {#each column as block (block[0].id)}
        <div class="sheet-block">
          {#each block as section (section.id)}
            <SheetSection {section} />
          {/each}
        </div>
      {/each}
      {#if c === columns.length - 1 && layout.notes.length}
        <details class="sheet-section sheet-notes" id="sheet-notes">
          <summary class="sheet-notes-summary">
            <h3 class="sheet-section-title">
              Notes <span class="sheet-section-units"
                >({layout.notes.length})</span
              >
            </h3>
          </summary>
          <ol class="sheet-note-list">
            {#each layout.notes as note (note.n)}
              <li id="sheet-note-{note.n}" value={note.n} tabindex="-1">
                {note.text}
              </li>
            {/each}
          </ol>
        </details>
      {/if}
    </div>
  {/each}
</div>
