<script lang="ts">
  import type { HTMLDetailsAttributes } from 'svelte/elements';
  import { getInlineSVG } from '../../utils/iconPaths';

  let {
    label,
    children,
    ...attributes
  }: HTMLDetailsAttributes & {
    label: string;
  } = $props();
</script>

<details {...attributes}>
  <summary>
    <span aria-hidden="true">{@html getInlineSVG('CHEVRON_RIGHT')}</span>
    {label}
  </summary>
  {@render children?.()}
</details>

<style>
  summary {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    cursor: pointer;
    list-style: none;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  span {
    flex: none;
    transition: transform var(--motion-panel) ease;
  }

  span :global(svg) {
    display: block;
    width: var(--icon-small);
    height: var(--icon-small);
  }

  details[open] > summary > span {
    transform: rotate(90deg);
  }
</style>
