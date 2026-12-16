<script lang="ts">
  import type { SheetChoice } from '../../services/degree/sheet/sheetSelection';
  import {
    TRACKING_SHEETS_URL,
    classYearFromRecord,
  } from '../../services/degree/sheet/sheetSelection';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import { degreeState } from './degreeState.svelte';

  /** Asked when the Workday record doesn't settle which sheet to show. */
  let { choice }: { choice: Extract<SheetChoice, { kind: 'pick' }> } = $props();

  const major = $derived(degreeState.record?.major ?? 'your major');
  const classYear = $derived(
    degreeState.record ? classYearFromRecord(degreeState.record) : null,
  );
  const WHY: Record<typeof choice.why, () => string> = {
    several: () => `WPI has several ${major} sheets. Which is yours?`,
    no_year: () =>
      `WPI has no ${major} sheet for the class of ${classYear}. Pick the closest one.`,
    no_class_year: () =>
      `Your class year isn't in the Workday export. Pick your ${major} sheet.`,
    no_program: () =>
      `WPI hasn't posted a tracking sheet for ${major}. Choose a program above to use another one.`,
    no_copy: () =>
      `WPI's ${major} sheet for the class of ${classYear} isn't a PDF, so it can't be shown here. Choose another sheet above.`,
  };

  const options = $derived(
    [...choice.options].sort((a, b) => b.classYear - a.classYear),
  );
</script>

<div class="degree-pane degree-prose">
  <h2 class="sheet-prompt-title">{WHY[choice.why]()}</h2>
  {#if options.length}
    <ul class="sheet-prompt-options">
      {#each options as s (s.id)}
        <li>
          <button
            type="button"
            class="btn btn-secondary"
            onclick={() => degreeSheetService.selectSheet(s.id)}
            >{s.concentration ?? s.program}, class of {s.classYear}</button
          >
        </li>
      {/each}
    </ul>
  {/if}
  <p class="degree-note">
    <a
      href={choice.url ?? TRACKING_SHEETS_URL}
      target="_blank"
      rel="noopener noreferrer"
      >{choice.url ? "Open WPI's file" : "WPI's tracking sheets"}</a
    >
  </p>
</div>
