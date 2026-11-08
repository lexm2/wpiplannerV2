<script lang="ts">
  import { degreeState } from './degreeState.svelte';
  import { degreePlanService } from '../../services/degree/degreePlanService';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import { appState } from '../../core/state/appState.svelte';
  import { RAIL, fillSheet } from '../../services/degree/sheet/fillSheet';
  import { applyMove } from '../../services/degree/sheet/placement';
  import {
    groupRail,
    type RailGroup,
    type RailGroupId,
  } from '../../services/degree/sheet/railGroups';
  import AssignMenu from './AssignMenu.svelte';
  import {
    courseDrag,
    draggableCourse,
    RAIL_TARGET,
    SLOT_MS,
  } from './courseDrag.svelte';
  import { slideFade } from '../transitions';
  import { placesBySheet } from '../phoneLayout.svelte';

  /**
   * Nothing grows or shrinks in place. Dragging a tile out closes its slot
   * (courseDrag collapses the placeholder it left behind), and dragging one in
   * opens a slot ahead of it here, so on release the tile simply appears in a
   * gap that already fits it. That is also why the tiles carry no transition
   * of their own - a slide/fade would fire again after a drop had already
   * moved the tile away.
   */
  const railGroups = $derived(groupRail(degreeState.fill?.rail ?? []));
  const count = $derived(degreeState.actionable.length);
  const total = $derived(degreeState.fill?.rail.length ?? 0);

  /** Highlighted while a placed course is dragged back here. */
  const dragOver = $derived(
    courseDrag.entryKey !== null && courseDrag.target === RAIL_TARGET,
  );

  let railEl = $state<HTMLElement | null>(null);

  /**
   * Where a course dragged in from the sheet would land. The rail's order
   * comes from the fill, not from the drop point, so ask the fill what it
   * would return once the course is put away - that way the slot opens
   * exactly where the tile ends up.
   *
   * null while nothing is incoming, including for a tile lifted out of the
   * rail itself: that one still holds its own slot.
   */
  const incoming = $derived.by<{
    group: RailGroup;
    index: number;
  } | null>(() => {
    const key = courseDrag.entryKey;
    const sheet = degreeState.activeSheet;
    if (key === null || courseDrag.target !== RAIL_TARGET || !sheet)
      return null;
    const entry = degreeState.entryByKey.get(key);
    const from = degreeSheetService.slotOf(key);
    if (!entry || from === null) return null;
    const pins = applyMove(degreeState.pins, { entry, from, to: RAIL });
    const next = groupRail(fillSheet(sheet, degreeState.entries, pins).rail);
    for (const group of next) {
      const index = group.items.findIndex(i => i.entry.key === key);
      if (index >= 0) return { group, index };
    }
    return null;
  });

  const ORDER: RailGroupId[] = ['schedule', 'no_slot', 'pinned', 'not_counted'];

  /** The groups, plus an empty one for the course being dragged in when it starts a group. */
  const groups = $derived.by<RailGroup[]>(() => {
    if (!incoming || railGroups.some(g => g.id === incoming.group.id))
      return railGroups;
    return [...railGroups, { ...incoming.group, items: [] }].sort(
      (a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id),
    );
  });

  /** A rail tile's height, not the dragged one's: the tile is narrower here. */
  const slotHeight = $derived.by(() => {
    if (incoming === null) return 0;
    const sample = railEl?.querySelector<HTMLElement>('.course-tile');
    return sample?.offsetHeight || courseDrag.height || 60;
  });

  /** The tiles of a group, with the incoming course's empty slot spliced in. */
  function slotsOf(group: RailGroup) {
    const list: { key: string; item: RailGroup['items'][number] | null }[] =
      group.items.map(item => ({ key: item.entry.key, item }));
    if (incoming?.group.id === group.id)
      list.splice(incoming.index, 0, { key: 'incoming', item: null });
    return list;
  }
</script>

<div class="degree-rail-inner" class:drag-over={dragOver} bind:this={railEl}>
  <header class="degree-rail-head">
    <h2 class="degree-rail-title">To place</h2>
    <span class="degree-rail-count">{count}</span>
  </header>

  {#if total === 0 && incoming === null}
    <p class="empty-state">
      {#if appState.selectedCourses.length === 0}
        Your schedule has no courses yet. Add courses on the Classes page and
        they will show up here to place.
      {:else}
        Everything is placed. Courses you add to your schedule will show up
        here.
      {/if}
    </p>
  {:else}
    <p class="degree-rail-hint">
      {placesBySheet()
        ? "Use a course's Place button to put it in a slot."
        : "Drag onto a slot, or use a course's Place menu."}
    </p>
    {#each groups as group (group.id)}
      <section
        class="degree-rail-group"
        aria-labelledby="rail-group-{group.id}"
      >
        <h3 class="degree-rail-group-title" id="rail-group-{group.id}">
          {group.label}
        </h3>
        {#if group.note}
          <p class="degree-rail-group-note">{group.note}</p>
        {/if}
        <div class="degree-rail-list">
          {#each slotsOf(group) as slot (slot.key)}
            {#if slot.item === null}
              <!-- The gap held open for the course being dragged in.
                   |global because the {#if} is mounted and unmounted by the
                   {#each} around it, and a local transition stays silent for
                   that. Separate in:/out: rather than one transition:, because
                   a bidirectional transition builds its config once and reuses
                   it - the outro would never see `settling`, and the gap would
                   collapse under the real tile arriving in its place. -->
              <div
                class="degree-rail-slot"
                style:height="{slotHeight}px"
                aria-hidden="true"
                in:slideFade|global={{ duration: SLOT_MS }}
                out:slideFade|global={{
                  duration: courseDrag.settling ? 0 : SLOT_MS,
                }}
              ></div>
            {:else}
              {@const entry = slot.item.entry}
              <div
                class="course-tile course-tile-draggable"
                class:is-schedule={entry.source === 'schedule'}
                class:is-progress={entry.source === 'in_progress'}
                class:is-transfer={entry.source === 'transfer'}
                data-entry-key={entry.key}
                use:draggableCourse={{ entryKey: entry.key, from: null }}
                title={placesBySheet()
                  ? undefined
                  : 'Drag onto a slot to place it'}
              >
                <div class="course-tile-top">
                  <button
                    type="button"
                    class="course-tile-code"
                    onclick={e => {
                      e.stopPropagation();
                      degreePlanService.openCourse(entry.code, entry.year);
                    }}>{entry.code}</button
                  >
                  {#if entry.termLabel}
                    <span class="course-tile-term">{entry.termLabel}</span>
                  {/if}
                </div>
                <span class="course-tile-title">{entry.title}</span>
                <div class="course-tile-actions">
                  <AssignMenu
                    entryKey={entry.key}
                    label="Place {entry.code} in a section"
                  />
                </div>
              </div>
            {/if}
          {/each}
        </div>
      </section>
    {/each}
  {/if}
</div>
