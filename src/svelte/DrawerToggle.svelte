<script lang="ts">
  import { getInlineSVG } from '../utils/iconPaths';
  import {
    openDrawer,
    isDrawerOpen,
    type DrawerId,
  } from './drawerState.svelte';

  /**
   * Opens a side panel's drawer. CSS shows it only below that panel's
   * breakpoint (side-panel.css), so above it there is nothing to click. The
   * icon is a panel docked on the side the drawer slides from, or a list for
   * a drawer of items, which can also show how many it holds.
   */
  let {
    drawer,
    label,
    side,
    icon = 'panel',
    count,
  }: {
    drawer: DrawerId;
    label: string;
    side: 'left' | 'right';
    icon?: 'panel' | 'list';
    count?: number;
  } = $props();

  const drawerIcon = $derived(
    icon === 'list'
      ? 'LIST'
      : side === 'left'
        ? 'LAYOUT_SIDEBAR'
        : 'LAYOUT_SIDEBAR_RIGHT',
  );
</script>

<button
  type="button"
  class="btn icon-action drawer-toggle drawer-toggle-{drawer}"
  aria-label={label}
  aria-expanded={isDrawerOpen(drawer)}
  title={count ? `${label} (${count})` : label}
  onclick={() => openDrawer(drawer)}
>
  {@html getInlineSVG(drawerIcon, 'drawer-toggle-icon')}
  <span class="drawer-toggle-label">{label}</span>
  {#if count}
    <span class="drawer-toggle-count" aria-hidden="true">{count}</span>
  {/if}
</button>
