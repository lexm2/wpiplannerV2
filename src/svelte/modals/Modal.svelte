<script lang="ts">
  import type { Snippet } from 'svelte';
  import CloseButton from '../ui/CloseButton.svelte';
  import { trapFocus } from './trapFocus';
  import { uiState } from '../../services/ui/uiState.svelte';
  import { fade } from 'svelte/transition';
  import { scrim, riseFade, dur } from '../transitions';
  import { fileDropTarget } from '../fileDropTarget';

  let {
    typeId,
    title,
    header,
    showHeader = false,
    extraClass,
    dialogClass,
    noTransform = false,
    onFileDrop,
    fileDropLabel = 'Drop to import calendar events',
    onRequestClose,
    children,
  }: {
    typeId: string;
    title?: string;
    /**
     * Custom header content (receives the close function). Overrides the default
     * title+close header. For modals with tabs/extra controls in the header.
     */
    header?: Snippet<[() => void]>;
    /** Render the built-in `title` + close-button header inside the content. */
    showHeader?: boolean;
    /** Extra class(es) on the backdrop, e.g. 'filter-modal' for width/scoping. */
    extraClass?: string;
    /** Extra class(es) on the dialog, e.g. 'schedule-picker-modal-dialog'. */
    dialogClass?: string;
    /** Keeps the fade but drops the rise, for dialogs with position:fixed descendants (a transform would become their containing block). */
    noTransform?: boolean;
    /** Makes the whole modal a drop target for a file. */
    onFileDrop?: (file: File) => void;
    fileDropLabel?: string;
    onRequestClose: () => void;
    children: Snippet<[() => void]>;
  } = $props();

  // Enter: the backdrop darkens, then the dialog fades and rises into it a
  // beat later. Exit reverses the order and runs faster. Both halves live in
  // `scrim`/`riseFade`, which read the direction themselves - see the note
  // there on why this is one `transition:` and not split in:/out:.
  //
  // `|global` because ModalLayer's {#each} unmounts us, so a local outro
  // would never play.

  // A press inside the dialog that is released on the backdrop is reported as
  // a click on the backdrop (their common ancestor), so only a press that
  // began there counts as a click-away. Otherwise dragging out of a text field
  // while selecting would close the window.
  let pressedOnBackdrop = false;

  function backdropPress(event: PointerEvent): void {
    pressedOnBackdrop = event.target === event.currentTarget;
  }

  function backdropClick(event: MouseEvent): void {
    const pressed = pressedOnBackdrop;
    pressedOnBackdrop = false;
    if (pressed && event.target === event.currentTarget) onRequestClose();
  }

  function stop(event: MouseEvent): void {
    event.stopPropagation();
  }

  // Escape is bound on the window, so every stacked dialog sees the same
  // event. Only the topmost closes, and not when something inside it already
  // used the key (preventDefault), such as cancelling an edit.
  let fileOver = $state(false);

  const isTop = $derived(uiState.openModals.at(-1) === typeId);

  function onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    if (isTop && event.key === 'Escape') {
      // Claimed, so window listeners that run after this one (the section
      // wizard) know the key was spent on the modal.
      event.preventDefault();
      onRequestClose();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (backdrop is click-to-close; Escape is handled on svelte:window) -->
<div
  class="modal-backdrop modal-container {extraClass ?? ''}"
  data-modal-type={typeId}
  transition:scrim|global
  onpointerdown={backdropPress}
  onclick={backdropClick}
  use:fileDropTarget={onFileDrop
    ? { onActiveChange: active => (fileOver = active), onFile: onFileDrop }
    : undefined}
>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (dialog onclick only stops backdrop propagation) -->
  <div
    class="modal-dialog {dialogClass ?? ''}"
    transition:riseFade|global={{ transform: !noTransform }}
    role="dialog"
    aria-modal="true"
    aria-label={title}
    onclick={stop}
    use:trapFocus
  >
    {#if fileOver}
      <div class="modal-drop-overlay" transition:fade={{ duration: dur(150) }}>
        <span>{fileDropLabel}</span>
      </div>
    {/if}
    <div class="modal-content">
      {#if header}
        {@render header(onRequestClose)}
      {:else if showHeader}
        <div class="modal-header">
          <h2 class="modal-title">{title}</h2>
          <CloseButton onclick={onRequestClose} />
        </div>
      {/if}
      {@render children(onRequestClose)}
    </div>
  </div>
</div>
