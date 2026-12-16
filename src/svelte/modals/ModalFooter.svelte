<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '../ui/Button.svelte';

  let {
    children,
    onCancel,
    cancelLabel = 'Cancel',
    class: placement,
  }: {
    children: Snippet;
    onCancel?: () => void;
    cancelLabel?: string;
    class?: string;
  } = $props();
</script>

<div class={['modal-footer', placement]}>
  {#if onCancel}<Button onclick={onCancel}>{cancelLabel}</Button>{/if}
  {@render children()}
</div>
