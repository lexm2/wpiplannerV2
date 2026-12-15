<script lang="ts">
  import { untrack } from 'svelte';
  import type { TrackingSheetIndexEntry } from '../../types/trackingSheet';
  import { concentrationLabel } from '../../services/degree/sheet/sheetFormat';
  import { degreeState } from './degreeState.svelte';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';

  /**
   * Program, then concentration if it has any, then class year: the three
   * choices that name a tracking sheet. Used where the student has no sheet
   * yet (the import view) and to change it.
   */
  let {
    submitLabel,
    initialProgram = null,
    onPick,
  }: {
    submitLabel: string;
    /** Preselect this program, e.g. the student's major with no sheet for their year. */
    initialProgram?: string | null;
    onPick: (id: string) => void;
  } = $props();

  const readable = $derived<TrackingSheetIndexEntry[]>(
    (degreeState.index?.sheets ?? []).filter(s => s.status === 'ok'),
  );
  const programs = $derived(
    [...new Set(readable.map(s => s.program))].sort((a, b) =>
      a.localeCompare(b),
    ),
  );

  // Start on the sheet the page is showing, else the program asked for. A
  // value read once on purpose: the selects own the state from then on.
  const start = untrack(() => {
    const current = degreeState.activeSheet;
    const entry = degreeState.index?.sheets.find(s => s.id === current?.id);
    return {
      program: entry?.program ?? initialProgram ?? '',
      concentration: entry?.concentration ?? null,
      year: entry?.classYear ?? null,
    };
  });
  let program = $state(start.program);
  let concentration = $state<string | null>(start.concentration);
  let year = $state<number | null>(start.year);

  const ofProgram = $derived(readable.filter(s => s.program === program));
  const concentrations = $derived([
    ...new Set(ofProgram.map(s => s.concentration)),
  ]);
  const ofConcentration = $derived(
    ofProgram.filter(s => s.concentration === concentration),
  );
  const years = $derived(
    [...new Set(ofConcentration.map(s => s.classYear))].sort((a, b) => b - a),
  );
  const picked = $derived(
    ofConcentration.find(s => s.classYear === year) ?? null,
  );

  function setProgram(next: string): void {
    program = next;
    const first = readable.filter(s => s.program === next);
    concentration = first.find(s => s.concentration === null)
      ? null
      : (first[0]?.concentration ?? null);
    setConcentration(concentration);
  }

  function setConcentration(next: string | null): void {
    concentration = next;
    const latest = readable
      .filter(s => s.program === program && s.concentration === next)
      .map(s => s.classYear)
      .sort((a, b) => b - a)[0];
    year = latest ?? null;
  }

  // A program asked for before the list arrived still needs its defaults.
  $effect(() => {
    if (readable.length && program && year === null)
      untrack(() => setProgram(program));
  });

  const hasConcentrations = $derived(concentrations.some(c => c !== null));
</script>

{#if degreeState.indexStatus === 'error'}
  <p class="degree-dropzone-error" role="alert">
    {degreeState.indexError}
    <button
      type="button"
      class="degree-link-btn"
      onclick={() => degreeSheetService.retry()}>Try again</button
    >
  </p>
{:else if !degreeState.index}
  <p class="degree-dropzone-status" role="status">Loading tracking sheets...</p>
{:else}
  <form
    class="sheet-picker"
    onsubmit={e => {
      e.preventDefault();
      if (picked) onPick(picked.id);
    }}
  >
    <label class="sheet-picker-field">
      <span>Program</span>
      <select value={program} onchange={e => setProgram(e.currentTarget.value)}>
        {#if !program}<option value="" disabled>Choose a program</option>{/if}
        {#each programs as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
    </label>
    {#if hasConcentrations}
      <label class="sheet-picker-field">
        <span>Concentration</span>
        <select
          value={concentration ?? ''}
          onchange={e => setConcentration(e.currentTarget.value || null)}
        >
          {#each concentrations as name (name ?? '')}
            <option value={name ?? ''}>{concentrationLabel(name)}</option>
          {/each}
        </select>
      </label>
    {/if}
    <label class="sheet-picker-field">
      <span>Class year</span>
      <select
        value={year ?? ''}
        disabled={!years.length}
        onchange={e => (year = Number(e.currentTarget.value) || null)}
      >
        {#each years as y (y)}
          <option value={y}>Class of {y}</option>
        {/each}
      </select>
    </label>
    <button type="submit" class="btn btn-primary" disabled={!picked}
      >{submitLabel}</button
    >
  </form>
{/if}
