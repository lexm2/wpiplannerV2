<script lang="ts">
  import type { TrackingSheetIndexEntry } from '../../types/trackingSheet';
  import { closestSheet } from '../../services/degree/sheet/sheetSelection';
  import { degreeState } from './degreeState.svelte';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';

  /**
   * Program, concentration and class year: the three choices that name a
   * tracking sheet. Changing one goes straight to the closest sheet that has
   * it. With no sheet yet there is only the program to ask for.
   */
  const sheets = $derived<TrackingSheetIndexEntry[]>(
    (degreeState.index?.sheets ?? []).filter(s => !s.problem),
  );
  const current = $derived.by(() => {
    const { choice } = degreeState;
    return choice.kind === 'sheet'
      ? (sheets.find(s => s.id === choice.id) ?? null)
      : null;
  });

  const programs = $derived(
    [...new Set(sheets.map(s => s.program))].sort((a, b) => a.localeCompare(b)),
  );
  const ofProgram = $derived(
    sheets.filter(s => s.program === current?.program),
  );
  const concentrations = $derived([
    ...new Set(ofProgram.map(s => s.concentration)),
  ]);
  const years = $derived(
    ofProgram
      .filter(s => s.concentration === current?.concentration)
      .map(s => s.classYear)
      .sort((a, b) => b - a),
  );

  function change(want: Partial<TrackingSheetIndexEntry>): void {
    const next = closestSheet(sheets, {
      program: current?.program ?? '',
      concentration: current?.concentration ?? null,
      classYear: current?.classYear ?? null,
      ...want,
    });
    if (next) degreeSheetService.selectSheet(next.id);
  }
</script>

{#if degreeState.indexStatus === 'error'}
  <p class="degree-error" role="alert">
    WPI's list of sheets could not be loaded.
    <button
      type="button"
      class="degree-link-btn"
      onclick={() => degreeSheetService.retry()}>Try again</button
    >
  </p>
{:else if degreeState.index}
  <div class="sheet-picker">
    <label class="sheet-picker-field sheet-picker-program">
      <span>Program</span>
      <select
        value={current?.program ?? ''}
        onchange={e => change({ program: e.currentTarget.value })}
      >
        {#if !current}<option value="" disabled>Choose a program</option>{/if}
        {#each programs as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
    </label>
    {#if current && concentrations.length > 1}
      <label class="sheet-picker-field sheet-picker-concentration">
        <span>Concentration</span>
        <select
          value={current.concentration ?? ''}
          onchange={e =>
            change({ concentration: e.currentTarget.value || null })}
        >
          {#each concentrations as name (name ?? '')}
            <option value={name ?? ''}>{name ?? 'None'}</option>
          {/each}
        </select>
      </label>
    {/if}
    {#if current}
      <label class="sheet-picker-field">
        <span>Class of</span>
        <select
          value={current.classYear}
          onchange={e => change({ classYear: Number(e.currentTarget.value) })}
        >
          {#each years as year (year)}
            <option value={year}>{year}</option>
          {/each}
        </select>
      </label>
    {/if}
  </div>
{:else}
  <p class="degree-note" role="status">Loading tracking sheets...</p>
{/if}
