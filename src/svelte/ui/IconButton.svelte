<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { getInlineSVG, type IconName } from '../../utils/iconPaths';

  let {
    icon,
    label,
    title = label,
    class: placement,
    ...attributes
  }: Omit<HTMLButtonAttributes, 'children' | 'type' | 'aria-label'> & {
    icon: IconName;
    label: string;
  } = $props();
</script>

<button
  {...attributes}
  type="button"
  {title}
  aria-label={label}
  class={['btn', 'icon-action', placement]}
>
  {@html getInlineSVG(icon)}
</button>
