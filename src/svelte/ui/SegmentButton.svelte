<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from './Button.svelte';
  import type { IconName } from '../../utils/iconPaths';

  let {
    selected,
    onclick,
    icon,
    children,
  }: {
    selected: boolean;
    onclick: () => void;
    icon?: IconName;
    children: Snippet;
  } = $props();
</script>

<Button
  variant={selected ? 'primary' : 'quiet'}
  class={['segmented-btn', { active: selected }]}
  aria-pressed={selected}
  {onclick}
  {icon}
>
  {@render children()}
</Button>
