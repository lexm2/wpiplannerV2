<script lang="ts">
  import { appState } from '../core/state/appState.svelte';
  import IconButton from './ui/IconButton.svelte';
  import { historyFrozen } from './historyLock';

  let {
    onUndo,
    onRedo,
  }: {
    onUndo: () => void;
    onRedo: () => void;
  } = $props();

  // UndoRedoManager publishes availability to these runes on every history
  // change, so the buttons' disabled state stays in sync automatically.
  const canUndo = $derived(appState.canUndo);
  const canRedo = $derived(appState.canRedo);
  const frozen = $derived(historyFrozen());
</script>

<IconButton
  id="undo-btn"
  class="header-control"
  label="Undo (Ctrl+Z)"
  disabled={!canUndo || frozen}
  onclick={onUndo}
  icon="ARROW_BACK_UP"
/>
<IconButton
  id="redo-btn"
  class="header-control"
  label="Redo (Ctrl+Y)"
  disabled={!canRedo || frozen}
  onclick={onRedo}
  icon="ARROW_FORWARD_UP"
/>
