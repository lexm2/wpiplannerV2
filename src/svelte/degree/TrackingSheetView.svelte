<script lang="ts">
  import type { TrackingSheet } from '../../types/trackingSheet';
  import { layoutSheet } from '../../services/degree/sheet/sheetLayout';
  import SheetSection from './SheetSection.svelte';

  let { sheet }: { sheet: TrackingSheet } = $props();

  const layout = $derived(layoutSheet(sheet));
</script>

<!-- Two columns as on the paper sheet while the pane is wide, one when it is
     not; the same DOM either way, so a section that continues in the second
     column reads straight on from its first half when they stack. -->
<div class="sheet-columns-wrap">
  <div class="sheet-grid">
    {#each layout.columns as column, c (c)}
      <div class="sheet-col">
        {#each column as block (`${block.section.id}:${block.continued}`)}
          <SheetSection {block} />
        {/each}
        {#if c === 1 && layout.notes}
          <section
            class="sheet-section sheet-notes"
            aria-labelledby="sheet-notes-title"
          >
            <header class="sheet-section-head">
              <h3 class="sheet-section-title" id="sheet-notes-title">Notes</h3>
            </header>
            <ol class="sheet-note-list">
              {#each layout.notes.notes as note (note.n)}
                <li id="sheet-note-{note.n}" value={note.n} tabindex="-1">
                  {note.text}
                </li>
              {/each}
            </ol>
          </section>
        {/if}
      </div>
    {/each}
  </div>
</div>
