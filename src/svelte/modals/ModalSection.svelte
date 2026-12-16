<script lang="ts">
  import type { Snippet } from 'svelte';

  // Shared shell for a dialog section. The optional `actions` snippet
  // renders in the header (e.g. a Clear button); the body goes in `children`.
  let {
    title,
    actions,
    children,
  }: {
    title: string;
    actions?: Snippet;
    children: Snippet;
  } = $props();
</script>

<div class="modal-section">
  <div class="modal-section-header">
    <h3 class="modal-section-title">{title}</h3>
    {#if actions}<div class="modal-section-actions">
        {@render actions()}
      </div>{/if}
  </div>
  {@render children()}
</div>
