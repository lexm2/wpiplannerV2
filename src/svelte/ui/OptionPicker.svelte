<script lang="ts" generics="T extends string | number | null">
  import { backdropDismiss } from '../backdropDismiss';
  import { steppedIndex } from '../menuKeys';
  import { getInlineSVG } from '../../utils/iconPaths';
  import CloseButton from './CloseButton.svelte';
  import TextField from './TextField.svelte';

  /**
   * One choice from a list too long, or with names too long, for the browser's
   * own dropdown to show well on a phone. A short fixed set stays a <select>
   * or a row of SegmentButtons.
   */
  let {
    label,
    value,
    options,
    onchange,
    placeholder,
    search,
    section,
  }: {
    label: string;
    /** undefined while nothing is chosen. */
    value: T | undefined;
    /** Labels are what is shown and searched, so each must be unique. */
    options: { value: T; label: string }[];
    onchange: (value: T) => void;
    placeholder?: string;
    search?: string;
    /** Heading an option is listed under, from its label. */
    section?: (label: string) => string;
  } = $props();

  let trigger: HTMLButtonElement;
  let dialog: HTMLDialogElement;
  let list: HTMLDivElement;
  let query = $state('');
  let expanded = $state(false);
  const shown = $derived(
    options.find(option => option.value === value)?.label ?? placeholder,
  );
  const groups = $derived.by(() => {
    const result = new Map<string, typeof options>();
    const term = query.trim().toLowerCase();
    for (const option of options) {
      if (!option.label.toLowerCase().includes(term)) continue;
      const key = section?.(option.label) ?? '';
      if (!result.has(key)) result.set(key, []);
      result.get(key)!.push(option);
    }
    return result;
  });

  // The on-screen keyboard can cover part of the layout viewport.
  function position() {
    const rect = trigger.getBoundingClientRect();
    dialog.style.setProperty('--anchor-left', rect.left + 'px');
    dialog.style.setProperty('--anchor-top', rect.bottom + 6 + 'px');
    const viewport = window.visualViewport;
    if (viewport) {
      dialog.style.setProperty('--visible-height', viewport.height + 'px');
      dialog.style.setProperty(
        '--visible-bottom',
        viewport.offsetTop + viewport.height + 'px',
      );
    }
  }

  $effect(() => {
    if (!expanded) return;
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  });

  function open() {
    position();
    dialog.showModal();
    expanded = true;
    const selected = dialog.querySelector<HTMLButtonElement>(
      '[aria-pressed=true]',
    );
    selected?.scrollIntoView({ block: 'center' });
    if (
      search &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches
    ) {
      dialog.querySelector('input')?.focus();
    } else {
      selected?.focus({ preventScroll: true });
    }
  }

  function close() {
    dialog.close();
    expanded = false;
    query = '';
    trigger.focus({ preventScroll: true });
  }

  const backdrop = backdropDismiss(close);

  function keys(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    const input = event.target instanceof HTMLInputElement;
    const items = [...dialog.querySelectorAll<HTMLButtonElement>('.choice')];
    if (!items.length || event.isComposing) return;
    if (input && event.key === 'Enter') {
      event.preventDefault();
      items[0].click();
      return;
    }
    // In the search field these two move the caret.
    if (input && (event.key === 'Home' || event.key === 'End')) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = steppedIndex(event.key, at, items.length);
    if (next === null) return;
    event.preventDefault();
    items[next].focus();
  }
</script>

<button
  type="button"
  class="picker-trigger"
  bind:this={trigger}
  aria-label="{label}, {shown}"
  aria-haspopup="dialog"
  aria-expanded={expanded}
  title={shown}
  onclick={open}
>
  <span>{shown}</span>
  {@html getInlineSVG('CHEVRON_DOWN')}
</button>
<dialog
  bind:this={dialog}
  aria-label={label}
  class:searchable={search}
  onkeydown={keys}
  oncancel={close}
  onpointerdown={backdrop.press}
  onclick={backdrop.click}
>
  <div class="panel">
    <header>
      <strong>{label}</strong>
      <CloseButton onclick={close} label="Close {label}" />
    </header>
    {#if search}
      <div class="search">
        <TextField
          type="search"
          placeholder={search}
          ariaLabel={search}
          bind:value={query}
          oninput={() => (list.scrollTop = 0)}
        />
      </div>
    {/if}
    <div class="options" bind:this={list}>
      {#each groups as [heading, choices] (heading)}
        {#if heading}<h3>{heading}</h3>{/if}
        {#each choices as option (option.label)}
          <button
            type="button"
            class="choice"
            aria-pressed={option.value === value}
            onclick={() => {
              close();
              onchange(option.value);
            }}>{option.label}</button
          >
        {/each}
      {:else}
        <p role="status">No matches. Try a different search.</p>
      {/each}
    </div>
  </div>
</dialog>

<style>
  .picker-trigger,
  .choice {
    display: flex;
    align-items: center;
    width: 100%;
    text-align: left;
    color: var(--color-text);
    background: none;
    border: none;
    border-radius: var(--radius-control);
    font: inherit;
    cursor: pointer;
  }
  .picker-trigger {
    height: 2.5rem;
    justify-content: space-between;
    gap: var(--space-2);
    padding: 0 var(--space-3);
    border: 1px solid var(--color-border);
    background: var(--color-background-alt);
    font-size: var(--font-size-detail);
  }
  .picker-trigger span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .picker-trigger :global(svg) {
    flex: none;
    width: 1rem;
    height: 1rem;
    color: var(--color-text-secondary);
  }
  .picker-trigger:hover,
  .choice:hover {
    background: var(--color-surface-hover);
  }
  button:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: -2px;
  }
  dialog {
    --width: min(20rem, 100vw - 1.5rem);
    position: fixed;
    inset: var(--anchor-top) auto auto
      min(var(--anchor-left), 100vw - var(--width) - 0.75rem);
    margin: 0;
    padding: 0;
    width: var(--width);
    max-width: none;
    max-height: none;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-card);
    color: var(--color-text);
    background: var(--color-surface-elevated);
    box-shadow: var(--effect-shadow-large);
    font: inherit;
    font-size: var(--font-size-card);
  }
  dialog.searchable {
    --width: min(25rem, 100vw - 1.5rem);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.18);
  }
  .panel {
    display: flex;
    flex-direction: column;
    max-height: min(
      32rem,
      var(--visible-bottom, 100dvh) - var(--anchor-top) - 1rem
    );
  }
  header {
    font-size: 1.125rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-1) var(--space-2) var(--space-1) var(--space-4);
  }
  header :global(.close-button) {
    width: 44px;
    height: 44px;
  }
  .search {
    padding: 0 var(--space-3) var(--space-3);
  }
  .search :global(input) {
    font-size: 1rem;
    min-height: 44px;
  }
  .options {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--space-1) var(--space-2) var(--space-2);
    border-top: 1px solid var(--color-border);
  }
  h3,
  p {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    color: var(--color-text-secondary);
    font-size: var(--font-size-detail);
  }
  .choice {
    padding: var(--space-2) var(--space-3);
    min-height: 44px;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }
  .choice[aria-pressed='true'] {
    background: var(--color-primary-background);
    box-shadow: inset 3px 0 var(--color-primary);
    font-weight: var(--font-weight-bold);
  }
  @media (max-width: 991px), (pointer: coarse) {
    .picker-trigger {
      height: 44px;
      font-size: 1rem;
      padding-inline: var(--space-2);
      gap: var(--space-1);
    }
    .choice {
      min-height: 52px;
      font-size: 1rem;
    }
  }
  @media (max-width: 560px), (max-width: 991px) and (max-height: 520px) {
    dialog,
    dialog.searchable {
      inset: auto 0 max(0px, 100dvh - var(--visible-bottom, 100dvh));
      width: 100%;
      border-radius: var(--radius-card) var(--radius-card) 0 0;
      padding-bottom: env(safe-area-inset-bottom);
    }
    dialog::backdrop {
      background: rgb(0 0 0 / 0.42);
    }
    .panel {
      max-height: min(80dvh, var(--visible-height, 100dvh) - 1rem);
    }
    .searchable .panel {
      height: 80dvh;
    }
  }
</style>
