<script lang="ts">
  import type { TrackingSheet } from '../../types/trackingSheet';
  import { WORKDAY_SHEET_ID } from '../../types/degree';
  import type { DegreeImportService } from '../../services/degree/degreeImportService';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import { unnumberedNotes } from '../../services/degree/sheet/sheetLayout';
  import {
    classYearFromRecord,
    programsForMajor,
    unparsedEntryFor,
  } from '../../services/degree/sheet/sheetSelection';
  import {
    concentrationLabel,
    sheetTitle,
  } from '../../services/degree/sheet/sheetFormat';
  import { openModal } from '../../services/ui/uiState.svelte';
  import { showConfirm } from '../modals/modalState.svelte';
  import { clickOutside } from '../clickOutside';
  import { menuKeys, refocusAfter } from './focusHelpers';
  import { scaleFade, slideFade } from '../transitions';
  import { degreeState } from './degreeState.svelte';
  import SheetPicker from './SheetPicker.svelte';

  let {
    sheet,
    workday,
    degreeImportService,
  }: {
    sheet: TrackingSheet;
    workday: boolean;
    degreeImportService: DegreeImportService;
  } = $props();

  const view = $derived(degreeState.view);
  const record = $derived(degreeState.record);
  const choice = $derived(view.kind === 'sheet' ? view.choice : null);
  const note = $derived(view.kind === 'sheet' ? view.note : null);

  const title = $derived(sheetTitle(sheet));
  const notes = $derived(unnumberedNotes(sheet));
  const pdfUrl = $derived(
    sheet.source.page > 1
      ? `${sheet.source.url}#page=${sheet.source.page}`
      : sheet.source.url,
  );

  let fileInput = $state<HTMLInputElement | null>(null);
  let menuOpen = $state(false);
  let menuTrigger = $state<HTMLButtonElement | null>(null);
  let changeTrigger = $state<HTMLButtonElement | null>(null);

  // A re-import runs over the record already on screen, so its progress and
  // failure show here rather than swapping the page for the import view.
  const parsing = $derived(degreeState.status === 'parsing');
  const error = $derived(
    degreeState.status === 'error' ? degreeState.errorMessage : null,
  );

  const chosenSheet = $derived(degreeState.config.sheetId);

  /** The index's sheets for the several-sheets prompt. */
  const choices = $derived(
    choice?.kind === 'workday' && choice.why.kind === 'choices'
      ? choice.why.entries
      : null,
  );
  const unmatched = $derived(
    choice?.kind === 'workday' && choice.why.kind === 'unmatched'
      ? choice.why
      : null,
  );
  const unreadable = $derived(
    unmatched?.reason === 'unparsed' && record && degreeState.index
      ? unparsedEntryFor(
          degreeState.index,
          record.major,
          classYearFromRecord(record),
        )
      : null,
  );
  const classYear = $derived(record ? classYearFromRecord(record) : null);
  const majorPrograms = $derived(
    record && degreeState.index
      ? programsForMajor(degreeState.index, record.major)
      : [],
  );

  function runFromMenu(action: () => void): () => void {
    return () => {
      // Back on the trigger first: a modal the action opens restores focus to
      // whatever held it, and the menu item is about to unmount.
      menuTrigger?.focus();
      menuOpen = false;
      action();
    };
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
        'This removes the imported Workday record, and with it where you placed its courses. The tracking sheet you picked and where you placed your scheduled courses are kept. Import the file again to start over.',
      confirmLabel: 'Clear',
      variant: 'danger',
      onConfirm: () => {
        degreeImportService.clear();
        // This menu may go with the record; the import page or the header is what is left.
        void refocusAfter(
          () =>
            document.querySelector<HTMLElement>(
              '#degree-page .degree-import-btn',
            ),
          () => document.getElementById('degree-summary-more-btn'),
        );
      },
    });
  }

  async function onInputChange(e: Event): Promise<void> {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const first = degreeState.record === null;
    try {
      await degreeImportService.importFromFile(file);
      if (first) openModal('degree-import-warning');
    } catch {
      /* surfaced in state */
    }
  }

  function pick(id: string): void {
    degreeSheetService.selectSheet(id);
    degreeState.changing = false;
    changeTrigger?.focus();
  }

  function useAutomatic(): void {
    degreeSheetService.selectSheet(null);
    degreeState.changing = false;
    changeTrigger?.focus();
  }
</script>

<svelte:window onkeydown={onKeydown} />

<header class="sheet-header">
  <div class="sheet-header-top">
    <h2 class="sheet-title">{title}</h2>
    {#if workday}
      <span class="sheet-badge">Built from your Workday export</span>
    {/if}
    <div class="sheet-header-actions">
      <button
        type="button"
        class="btn btn-secondary sheet-change-btn"
        aria-expanded={degreeState.changing}
        aria-controls="sheet-change-panel"
        bind:this={changeTrigger}
        onclick={() => (degreeState.changing = !degreeState.changing)}
        >Change sheet</button
      >
      <div class="degree-summary-more">
        <button
          type="button"
          class="degree-summary-more-btn"
          id="degree-summary-more-btn"
          aria-label="Degree record actions"
          aria-haspopup="true"
          aria-expanded={menuOpen}
          bind:this={menuTrigger}
          onclick={() => (menuOpen = !menuOpen)}>&#8943;</button
        >
        {#if menuOpen}
          <div
            class="degree-summary-menu"
            role="menu"
            use:menuKeys
            transition:scaleFade={{ duration: 150 }}
            use:clickOutside={{
              onOutside: () => (menuOpen = false),
              ignore: menuTrigger,
            }}
          >
            <button
              type="button"
              role="menuitem"
              class="assign-menu-item"
              disabled={parsing}
              onclick={runFromMenu(() => fileInput?.click())}
              >{record
                ? 'Re-import Workday progress'
                : 'Import Workday progress'}</button
            >
            {#if record}
              <button
                type="button"
                role="menuitem"
                class="assign-menu-item is-danger"
                onclick={runFromMenu(clearRecord)}>Clear record</button
              >
            {/if}
          </div>
        {/if}
        <input
          bind:this={fileInput}
          type="file"
          accept=".xlsx"
          id="degree-reimport-file"
          class="degree-file-input"
          onchange={onInputChange}
        />
      </div>
    </div>
  </div>

  <p class="sheet-meta">
    {#if sheet.classYear > 0}<span>Class of {sheet.classYear}</span>{/if}
    {#if sheet.effective}<span>{sheet.effective}</span>{/if}
    <a href={pdfUrl} target="_blank" rel="noopener noreferrer"
      >{workday ? "WPI's tracking sheets" : 'Official PDF'}</a
    >
  </p>

  {#if notes.length}
    <p class="sheet-header-notes">{notes.join(' · ')}</p>
  {/if}

  {#if parsing}
    <p class="degree-dropzone-status" role="status">Reading file...</p>
  {:else if error}
    <p class="degree-dropzone-error" role="alert">Import failed: {error}</p>
  {/if}

  {#if note}
    <p class="sheet-prompt" role="status">
      {note}
      <button
        type="button"
        class="degree-link-btn"
        onclick={() => degreeSheetService.retry()}>Try again</button
      >
    </p>
  {/if}

  {#if !record}
    <p class="sheet-prompt">
      Import your Workday progress to fill in the courses you have completed.
      <button
        type="button"
        class="btn btn-primary sheet-prompt-btn"
        disabled={parsing}
        onclick={() => fileInput?.click()}>Import Workday progress</button
      >
    </p>
  {/if}

  {#if choices && record}
    <p class="sheet-prompt">
      <label class="sheet-prompt-label">
        WPI has several {record.major} sheets; pick yours
        <select
          class="sheet-prompt-select"
          onchange={e => {
            if (e.currentTarget.value)
              degreeSheetService.selectSheet(e.currentTarget.value);
          }}
        >
          <option value="">Choose a sheet</option>
          {#each choices as c (c.id)}
            <option value={c.id}>{concentrationLabel(c.concentration)}</option>
          {/each}
        </select>
      </label>
    </p>
  {:else if unmatched && record}
    <p class="sheet-prompt">
      {#if unmatched.reason === 'no_program'}
        WPI hasn't posted a tracking sheet for {record.major}.
      {:else if unmatched.reason === 'no_year'}
        No {record.major} sheet for the class of {classYear}.
        {#if unmatched.availableYears.length}
          Sheets exist for the classes of {unmatched.availableYears.join(', ')}.
          <button
            type="button"
            class="degree-link-btn"
            onclick={() => (degreeState.changing = true)}>Pick one</button
          >
        {/if}
      {:else if unmatched.reason === 'unparsed'}
        WPI's sheet couldn't be read automatically.
        {#if unreadable}
          <a href={unreadable.url} target="_blank" rel="noopener noreferrer"
            >Open the PDF</a
          >.
        {/if}
      {:else}
        Your class year couldn't be worked out from the export.
        <button
          type="button"
          class="degree-link-btn"
          onclick={() => (degreeState.changing = true)}>Pick a sheet</button
        >
      {/if}
    </p>
  {/if}

  {#if degreeState.changing}
    <div
      class="sheet-change"
      id="sheet-change-panel"
      transition:slideFade={{ duration: 180 }}
    >
      <SheetPicker
        submitLabel="Use this sheet"
        initialProgram={majorPrograms[0] ?? null}
        onPick={pick}
      />
      <div class="sheet-change-more">
        {#if record && chosenSheet !== WORKDAY_SHEET_ID}
          <button
            type="button"
            class="btn btn-secondary"
            onclick={() => pick(WORKDAY_SHEET_ID)}
            >Use my Workday requirements</button
          >
        {/if}
        {#if record && chosenSheet !== null}
          <button type="button" class="btn btn-secondary" onclick={useAutomatic}
            >Pick the sheet for me</button
          >
        {/if}
      </div>
    </div>
  {/if}
</header>
