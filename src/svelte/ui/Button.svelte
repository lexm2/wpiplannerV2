<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { getInlineSVG, type IconName } from '../../utils/iconPaths';

  type Props = HTMLButtonAttributes & {
    variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
    icon?: IconName;
  };
  let {
    variant = 'secondary',
    icon,
    type = 'button',
    class: placement,
    children,
    ...attributes
  }: Props = $props();
</script>

<button {...attributes} {type} class={['btn', 'btn-' + variant, placement]}>
  {#if icon}<span aria-hidden="true" class="action-icon"
      >{@html getInlineSVG(icon)}</span
    >{/if}
  {@render children?.()}
</button>

<style>
  .action-icon,
  .action-icon :global(svg) {
    display: block;
    width: var(--icon-small);
    height: var(--icon-small);
    flex: none;
  }
</style>
