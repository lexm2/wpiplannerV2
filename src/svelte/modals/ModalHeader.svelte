<script lang="ts">
  import CloseButton from '../ui/CloseButton.svelte';

  let {
    title,
    count,
    onClose,
  }: {
    title: string;
    count?: number;
    onClose?: () => void;
  } = $props();
</script>

<div class="modal-header">
  <h2 class="modal-title">
    {title}
    {#if count}<span class="modal-title-count">({count})</span>{/if}
  </h2>
  {#if onClose}<CloseButton onclick={onClose} />{/if}
</div>
