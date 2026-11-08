<script lang="ts">
  import { degreeState, openMoveSheet } from './degreeState.svelte';
  import { groupRail } from '../../services/degree/sheet/railGroups';
  import { getInlineSVG } from '../../utils/iconPaths';
  import { slideFade } from '../transitions';

  /**
   * The To place rail's stand-in wherever the rail would have to stack above
   * the sheet (below 992px): the same courses, at the top of the page's one
   * scroller instead of in a capped second pane that clipped them. It folds to
   * a single row, each course opens the Move sheet, and placing the last one
   * removes it.
   */
  const groups = $derived(groupRail(degreeState.fill?.rail ?? []));
  const count = $derived(degreeState.actionable.length);
</script>

{#if groups.length}
  <section
    class="degree-to-place"
    id="degree-to-place"
    aria-label="Courses to place"
  >
    <button
      type="button"
      class="degree-to-place-head"
      aria-expanded={degreeState.toPlaceOpen}
      onclick={() => (degreeState.toPlaceOpen = !degreeState.toPlaceOpen)}
    >
      <span class="degree-to-place-title">To place</span>
      <span class="degree-to-place-count">{count}</span>
      <span class="degree-to-place-hint"
        >{count === 1 ? 'Needs a slot' : 'Need a slot'}</span
      >
      {@html getInlineSVG('CHEVRON_DOWN', 'degree-to-place-chevron')}
    </button>
    {#if degreeState.toPlaceOpen}
      <div
        class="degree-to-place-list"
        transition:slideFade={{ duration: 180 }}
      >
        {#each groups as group (group.id)}
          <h3 class="degree-to-place-group">{group.label}</h3>
          {#if group.note}
            <p class="degree-rail-group-note">{group.note}</p>
          {/if}
          {#each group.items as { entry } (entry.key)}
            <button
              type="button"
              class="degree-to-place-row"
              data-entry-key={entry.key}
              aria-label="Place {entry.code}, {entry.title}"
              onclick={() => openMoveSheet(entry.key)}
            >
              <span class="course-tile-code">{entry.code}</span>
              <span class="degree-to-place-name">{entry.title}</span>
              {@html getInlineSVG('CHEVRON_RIGHT', 'degree-to-place-go')}
            </button>
          {/each}
        {/each}
      </div>
    {/if}
  </section>
{/if}
