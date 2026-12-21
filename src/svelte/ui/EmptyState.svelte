<script lang="ts">
  import type { Snippet } from 'svelte';
  import { getInlineSVG, type IconName } from '../../utils/iconPaths';

  // The icon, heading and line of advice a panel shows before it has content.
  // --empty-state-title sizes the heading for a narrower panel.
  let {
    icon,
    title,
    children,
  }: { icon: IconName; title: string; children: Snippet } = $props();
</script>

<div class="empty">
  <span class="icon" aria-hidden="true">{@html getInlineSVG(icon)}</span>
  <h2>{title}</h2>
  <p>{@render children()}</p>
</div>

<style>
  .empty {
    text-align: center;
  }
  .icon {
    display: inline-grid;
    place-items: center;
    width: 4.75rem;
    height: 4.75rem;
    border-radius: 1.25rem;
    background: var(--color-primary-background);
    color: var(--color-primary);
    margin-bottom: var(--space-2);
  }
  .icon :global(svg) {
    width: 2.75rem;
    height: 2.75rem;
    stroke-width: 1.6;
  }
  h2 {
    font-weight: var(--font-weight-heavy);
    font-size: var(--empty-state-title, var(--font-size-title));
    letter-spacing: -0.025em;
    margin: var(--space-2) 0 var(--space-1);
  }
  p {
    font-size: var(--font-size-body);
    color: var(--color-text-secondary);
    line-height: 1.45;
    text-wrap: balance;
    margin: 0 0 var(--space-4);
  }
</style>
