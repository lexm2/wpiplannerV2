<script lang="ts">
  import { degreeState, openMoveSheet } from './degreeState.svelte';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import {
    bestEmptySlot,
    hasFittingEmptySlot,
  } from '../../services/degree/sheet/sectionSlots';
  import { placesBySheet } from '../phoneLayout.svelte';
  import { scaleFade } from '../transitions';
  import { clickOutside } from '../clickOutside';
  import {
    entryControl,
    menuKeys,
    neighbourControls,
    refocusAfter,
  } from './focusHelpers';

  /** The click/keyboard path for placing a course, alongside dragging. On a
   * phone or a touch screen it opens the Move sheet instead (MoveCourseSheet),
   * since touch can't drag. */
  let {
    entryKey,
    label = 'Place in a section',
    compact = false,
  }: {
    entryKey: string;
    label?: string;
    /** An icon-sized trigger, for a tile that already sits in a slot. */
    compact?: boolean;
  } = $props();

  let open = $state(false);
  let trigger = $state<HTMLButtonElement | null>(null);
  /** Opens upward from the trigger, unless there is no room above it. */
  let down = $state(false);

  const entry = $derived(degreeState.entryByKey.get(entryKey));
  const sheet = $derived(degreeState.activeSheet);
  const slotKey = $derived(degreeSheetService.slotOf(entryKey));
  const here = $derived(
    slotKey ? degreeState.fill?.placed[slotKey]?.entry.key === entryKey : false,
  );
  const placedIn = $derived.by(() => {
    if (!slotKey || !degreeState.slotRefs) return null;
    for (const [id, refs] of degreeState.slotRefs)
      if (refs.some(r => r.key === slotKey)) return id;
    return null;
  });
  const pinned = $derived(degreeState.pins[entryKey] !== undefined);

  /** The sections a course can go in, with room and fit worked out once. */
  const sections = $derived.by(() => {
    const fill = degreeState.fill;
    const refs = degreeState.slotRefs;
    if (!sheet || !fill || !refs || !entry) return [];
    return sheet.sections.flatMap(section => {
      const slots = refs.get(section.id);
      if (!slots?.length) return [];
      const p = fill.progress[section.id];
      const open = bestEmptySlot(slots, fill.placed, entry) !== null;
      return [
        {
          section,
          progress: p,
          full: !open,
          fits: open && hasFittingEmptySlot(slots, fill.placed, entry),
          current: placedIn === section.id,
        },
      ];
    });
  });

  /** The popup's tallest (its max-height), plus the gap to the trigger. */
  const POPUP_ROOM = 15 * 16 + 8;

  function onTrigger(): void {
    if (placesBySheet()) {
      openMoveSheet(entryKey);
      return;
    }
    if (!open && trigger) {
      // Room above, measured from where the popup hangs (a rail tile's own
      // top edge, else the button) to the top of whatever scrolls it.
      const anchor =
        trigger.closest<HTMLElement>('.degree-rail .course-tile') ?? trigger;
      const paneTop =
        trigger.closest('.degree-pane, .modal-body')?.getBoundingClientRect()
          .top ?? 0;
      down = anchor.getBoundingClientRect().top - paneTop < POPUP_ROOM;
    }
    open = !open;
  }

  /**
   * Placing a course usually unmounts this very menu (it leaves the rail, or
   * moves to another slot), so work out where focus goes next before it does:
   * the tile beside it, else the tile where it landed.
   */
  function afterMove(act: () => void): void {
    open = false;
    const row = trigger?.closest('[data-entry-key]') ?? null;
    act();
    void refocusAfter(
      () => trigger,
      ...neighbourControls(row, '.assign-menu-trigger'),
      () => entryControl(entryKey, '.assign-menu-trigger'),
    );
  }

  function choose(sectionId: string): void {
    afterMove(() => degreeSheetService.placeInSection(entryKey, sectionId));
  }

  function closeAndRefocus(): void {
    open = false;
    trigger?.focus();
  }

  // Escape from anywhere closes it, but only an open menu listens - every tile
  // carries one of these.
  $effect(() => {
    if (!open) return;
    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open = false;
    };
    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  });
</script>

<div class="assign-menu">
  <button
    type="button"
    class="assign-menu-trigger"
    class:is-compact={compact}
    aria-label={label}
    aria-haspopup="menu"
    aria-expanded={open}
    title={label}
    bind:this={trigger}
    onclick={onTrigger}
    onkeydown={e => {
      if (e.key === 'Escape' && open) {
        e.stopPropagation();
        closeAndRefocus();
      }
    }}>{compact ? '⋯' : 'Place...'}</button
  >

  {#if open}
    <div
      class="assign-menu-popup"
      class:opens-down={down}
      role="menu"
      tabindex="-1"
      use:menuKeys
      transition:scaleFade={{ duration: 150 }}
      use:clickOutside={{ onOutside: () => (open = false), ignore: trigger }}
      onkeydown={e => {
        // Keys stay inside the menu, so Escape has to be handled here.
        e.stopPropagation();
        if (e.key === 'Escape') closeAndRefocus();
      }}
    >
      {#each sections as item (item.section.id)}
        <button
          type="button"
          class="assign-menu-item assign-menu-section"
          class:is-current={item.current}
          class:fits={item.fits}
          role="menuitem"
          disabled={item.full}
          aria-current={item.current ? 'true' : undefined}
          onclick={() => choose(item.section.id)}
        >
          <span class="assign-menu-section-name">{item.section.title}</span>
          <span class="assign-menu-section-meta">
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
        <p class="assign-menu-empty">No sections to place in.</p>
      {/each}
      {#if here || (pinned && entry?.source !== 'schedule')}
        <div class="assign-menu-rule" role="separator"></div>
      {/if}
      {#if here}
        <button
          type="button"
          class="assign-menu-item"
          role="menuitem"
          onclick={() =>
            afterMove(() => degreeSheetService.sendToRail(entryKey))}
          >Back to To place</button
        >
      {/if}
      {#if pinned && entry && entry.source !== 'schedule'}
        <button
          type="button"
          class="assign-menu-item"
          role="menuitem"
          onclick={() => afterMove(() => degreeSheetService.unpin(entryKey))}
          >Let Workday place it</button
        >
      {/if}
    </div>
  {/if}
</div>
