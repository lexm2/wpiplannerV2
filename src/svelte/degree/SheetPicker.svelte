<script lang="ts">
  import OptionPicker from '../ui/OptionPicker.svelte';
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
    <div class="sheet-picker-field sheet-picker-program">
      <span>Program</span>
      <OptionPicker
        label="Program"
        value={current?.program}
        placeholder="Choose a program"
        options={programs.map(name => ({ value: name, label: name }))}
        search="Search programs"
        section={name => name[0]}
        onchange={program => change({ program })}
      />
    </div>
    {#if current && concentrations.length > 1}
      <div class="sheet-picker-field sheet-picker-concentration">
        <span>Concentration</span>
        <OptionPicker
          label="Concentration"
          value={current.concentration}
          options={concentrations.map(name => ({
            value: name,
            label: name ?? 'None',
          }))}
          onchange={concentration => change({ concentration })}
        />
      </div>
    {/if}
    {#if current}
      <div class="sheet-picker-field sheet-picker-year">
        <span>Class of</span>
        <OptionPicker
          label="Class of"
          value={current.classYear}
          options={years.map(year => ({ value: year, label: String(year) }))}
          onchange={classYear => change({ classYear })}
        />
      </div>
    {/if}
  </div>
{:else}
  <p class="degree-note" role="status">Loading tracking sheets...</p>
{/if}
