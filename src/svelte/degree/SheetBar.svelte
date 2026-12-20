<script lang="ts">
  import { tick } from 'svelte';
  import type { DegreeImportService } from '../../services/degree/degreeImportService';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import { trackingSheetService } from '../../services/degree/trackingSheetService';
  import { showAppError } from '../../services/ui/uiState.svelte';
  import { triggerFileDownload } from '../../utils/download';
  import { getInlineSVG } from '../../utils/iconPaths';
  import { logger } from '../../utils/logger';
  import { showConfirm } from '../modals/modalState.svelte';
  import { clickOutside } from '../clickOutside';
  import { scaleFade } from '../transitions';
  import { menuKeys, focusMenuItem, openingKey } from '../menuKeys';
  import { refocusAfter } from './focusHelpers';
  import { degreeState } from './degreeState.svelte';
  import { sheetZoom } from './sheetZoom.svelte';
  import { listStacked, phoneLayout } from '../phoneLayout.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import Button from '../ui/Button.svelte';
  import SheetPicker from './SheetPicker.svelte';

  let {
    degreeImportService,
    onPan,
  }: {
    degreeImportService: DegreeImportService;
    onPan: (direction: -1 | 1) => void;
  } = $props();

  const sheet = $derived(degreeState.activeSheet);
  const record = $derived(degreeState.record);
  const parsing = $derived(degreeState.status === 'parsing');
  // A re-import runs over the record already on screen, so its failure shows
  // here rather than swapping the page for the import view.
  const error = $derived(
    degreeState.status === 'error' ? degreeState.errorMessage : null,
  );

  /** WPI's own file, at the page this sheet is. */
  const original = $derived.by(() => {
    const entry = degreeState.index?.sheets.find(s => s.id === sheet?.id);
    if (!entry) return null;
    return entry.page > 1 ? `${entry.url}#page=${entry.page}` : entry.url;
  });

  const changed = $derived(
    Object.keys(degreeState.placements).length > 0 ||
      Object.keys(degreeState.written).length > 0,
  );

  let fileInput = $state<HTMLInputElement | null>(null);
  let menuOpen = $state(false);
  let menuTrigger = $state<HTMLButtonElement | null>(null);
  let menuEl = $state<HTMLElement | null>(null);
  let downloading = $state(false);

  function fromMenu(action?: () => void): () => void {
    return () => {
      // Back on the trigger first: a modal the action opens restores focus to
      // whatever held it, and the menu item is about to unmount.
      menuTrigger?.focus();
      menuOpen = false;
      action?.();
    };
  }

  async function openMenu(focus: 'first' | 'last' | null): Promise<void> {
    menuOpen = true;
    if (!focus) return;
    await tick();
    focusMenuItem(menuEl, focus);
  }

  function onTriggerKeydown(e: KeyboardEvent): void {
    const which = openingKey(e);
    if (!which) return;
    e.preventDefault();
    void openMenu(which);
  }

  function onKeydown(e: KeyboardEvent): void {
    // Only while open, so Escape still reaches modals otherwise.
    if (!menuOpen || e.key !== 'Escape') return;
    e.preventDefault();
    menuOpen = false;
    menuTrigger?.focus();
  }

  function clearRecord(): void {
    showConfirm({
      title: 'Clear degree record',
      message:
        'This removes the imported Workday record, and with it where you placed its courses. The sheet you picked, where you placed your scheduled courses and what you typed are kept. Import the file again to start over.',
      confirmLabel: 'Clear',
      variant: 'danger',
      onConfirm: () => {
        degreeImportService.clear();
        void refocusAfter(() => document.getElementById('degree-more-btn'));
      },
    });
  }

  function importFile(e: Event): void {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void degreeImportService.importFromFile(file);
  }

  async function download(): Promise<void> {
    // Safari leaves the line being typed in focused, and so not yet saved.
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    const { fill, written } = degreeState;
    if (!sheet || !fill || downloading) return;
    downloading = true;
    try {
      const [{ filledPdf }, page] = await Promise.all([
        import('../../services/degree/sheet/filledPdf'),
        trackingSheetService.pdf(sheet),
      ]);
      const pdf = await filledPdf(page, sheet, fill, written);
      triggerFileDownload(
        pdf as Uint8Array<ArrayBuffer>,
        `${sheet.id}-tracking-sheet.pdf`,
        'application/pdf',
      );
    } catch (err) {
      logger.error('Could not make the tracking sheet PDF', err);
      showAppError('The PDF could not be made. Please try again.');
    } finally {
      downloading = false;
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<header class="sheet-bar">
  <SheetPicker />
  <div class="sheet-bar-actions">
    {#if !record && !phoneLayout.current}
      {#if listStacked.current}
        <IconButton
          icon="FILE_UPLOAD"
          label="Import from Workday"
          disabled={parsing}
          onclick={() => fileInput?.click()}
        />
      {:else}
        <Button
          disabled={parsing}
          title="Fill in the courses you have completed from your Workday progress"
          onclick={() => fileInput?.click()}>Import from Workday</Button
        >
      {/if}
    {/if}
    {#if sheet}
      <div class="sheet-zoom" role="group" aria-label="Zoom">
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={!sheetZoom.canZoomOut}
          onclick={() => sheetZoom.out()}
          >{@html getInlineSVG('MINUS', 'sheet-bar-icon')}</button
        >
        <button
          type="button"
          class="sheet-zoom-fit"
          title="Fit the sheet to the page"
          aria-label="{sheetZoom.percent}%, fit the sheet to the page"
          aria-pressed={sheetZoom.fits}
          onclick={() => sheetZoom.fit()}>{sheetZoom.percent}%</button
        >
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={!sheetZoom.canZoomIn}
          onclick={() => sheetZoom.in()}
          >{@html getInlineSVG('PLUS', 'sheet-bar-icon')}</button
        >
      </div>
      {#if phoneLayout.current}
        <div
          class="sheet-zoom sheet-pan"
          role="group"
          aria-label="Move across sheet"
        >
          <button
            type="button"
            aria-label="Show left side"
            onclick={() => onPan(-1)}
            >{@html getInlineSVG('CHEVRON_LEFT', 'sheet-bar-icon')}</button
          >
          <button
            type="button"
            aria-label="Show right side"
            onclick={() => onPan(1)}
            >{@html getInlineSVG('CHEVRON_RIGHT', 'sheet-bar-icon')}</button
          >
        </div>
      {/if}
      {#if listStacked.current}
        <IconButton
          icon="DOWNLOAD"
          label={downloading ? 'Making PDF...' : 'Download PDF'}
          disabled={downloading}
          onclick={download}
        />
      {:else}
        <Button
          variant="primary"
          icon="DOWNLOAD"
          class="sheet-download"
          disabled={downloading}
          onclick={download}
          >{downloading ? 'Making PDF...' : 'Download PDF'}</Button
        >
      {/if}
    {/if}
    <div class="sheet-more">
      <button
        type="button"
        class="sheet-more-btn"
        id="degree-more-btn"
        aria-label="More degree actions"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        bind:this={menuTrigger}
        onkeydown={onTriggerKeydown}
        onclick={e => {
          if (menuOpen) menuOpen = false;
          // A click from Enter or Space has detail 0.
          else void openMenu(e.detail === 0 ? 'first' : null);
        }}>{@html getInlineSVG('DOTS_VERTICAL', 'sheet-bar-icon')}</button
      >
      {#if menuOpen}
        <div
          class="sheet-menu"
          role="menu"
          aria-label="More degree actions"
          bind:this={menuEl}
          use:menuKeys={{
            trigger: menuTrigger,
            onClose: () => (menuOpen = false),
          }}
          transition:scaleFade={{ duration: 150 }}
          use:clickOutside={{
            onOutside: () => (menuOpen = false),
            ignore: menuTrigger,
          }}
        >
          {#if original}
            <a
              role="menuitem"
              class="sheet-menu-item"
              href={original}
              target="_blank"
              rel="noopener noreferrer"
              onclick={fromMenu()}>Open WPI's blank PDF</a
            >
          {/if}
          <button
            type="button"
            role="menuitem"
            class="sheet-menu-item"
            disabled={parsing}
            onclick={fromMenu(() => fileInput?.click())}
            >{record ? 'Re-import from Workday' : 'Import from Workday'}</button
          >
          {#if sheet}
            <button
              type="button"
              role="menuitem"
              class="sheet-menu-item"
              disabled={!changed}
              onclick={fromMenu(() => degreeSheetService.startOver())}
              >Undo all my changes to this sheet</button
            >
          {/if}
          {#if record}
            <button
              type="button"
              role="menuitem"
              class="sheet-menu-item is-danger"
              onclick={fromMenu(clearRecord)}>Clear Workday record</button
            >
          {/if}
        </div>
      {/if}
    </div>
    <input
      bind:this={fileInput}
      type="file"
      accept=".xlsx"
      id="degree-import-file"
      class="degree-file-input"
      onchange={importFile}
    />
  </div>
  {#if parsing}
    <p class="degree-note" role="status">Reading file...</p>
  {:else if error}
    <p class="degree-error" role="alert">Import failed: {error}</p>
  {/if}
</header>
