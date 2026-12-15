<script lang="ts">
  import type { SheetSection } from '../../types/trackingSheet';
  import type { SheetSlotRef } from '../../services/degree/sheet/sheetAccepts';
  import { rulesFold } from '../../services/degree/sheet/sheetLayout';
  import { degreeState } from './degreeState.svelte';
  import { slideFade } from '../transitions';
  import SheetSlotRow from './SheetSlotRow.svelte';

  let { section }: { section: SheetSection } = $props();

  const id = $derived(`sheet-section-${section.id}`);
  const progress = $derived(degreeState.fill?.progress[section.id]);
  const done = $derived(
    !!progress &&
      progress.totalSlots > 0 &&
      progress.filledSlots >= progress.totalSlots,
  );

  type Run =
    | { kind: 'heading'; text: string }
    | { kind: 'text'; items: string[] }
    | { kind: 'slots'; slots: SheetSlotRef[] };

  const runs = $derived.by<Run[]>(() => {
    const refs = degreeState.slotRefs?.get(section.id) ?? [];
    let next = 0;
    const out: Run[] = [];
    for (const item of section.content) {
      const last = out[out.length - 1];
      if (item.type === 'heading') {
        out.push({ kind: 'heading', text: item.text });
      } else if (item.type === 'text') {
        if (last?.kind === 'text') last.items.push(item.text);
        else out.push({ kind: 'text', items: [item.text] });
      } else {
        const ref = refs[next++];
        if (!ref) continue;
        if (last?.kind === 'slots') last.slots.push(ref);
        else out.push({ kind: 'slots', slots: [ref] });
      }
    }
    return out;
  });

  /** The sheet prints its column headings once per section, above the first slots. */
  const firstSlotRun = $derived(runs.findIndex(r => r.kind === 'slots'));

  /** Subheadings show either way: they are what the slots under them are for. */
  const rulesFolds = $derived(rulesFold(section));
  /** Transient: whether the reader opened this section's rules. */
  let rulesOpen = $state(false);
  const showRules = $derived(!rulesFolds || rulesOpen);

  function goToNote(e: MouseEvent, n: number): void {
    e.preventDefault();
    const notes = document.getElementById('sheet-notes');
    if (notes instanceof HTMLDetailsElement) notes.open = true;
    const note = document.getElementById(`sheet-note-${n}`);
    note?.scrollIntoView({ block: 'center' });
    note?.focus({ preventScroll: true });
  }
</script>

{#if section.kind === 'group'}
  <h3 class="sheet-group">
    {section.title}
    {#if section.units}<span class="sheet-section-units">({section.units})</span
      >{/if}
  </h3>
{:else}
  <section
    class="sheet-section"
    class:is-done={done}
    class:in-group={section.group !== undefined}
    aria-labelledby={id}
  >
    <header class="sheet-section-head">
      <h3 class="sheet-section-title" {id}>
        {section.title}
        {#if section.units}<span class="sheet-section-units"
            >({section.units})</span
          >{/if}
      </h3>
      {#if section.noteRefs?.length}
        <span class="sheet-section-notes">
          {section.noteRefs.length === 1 ? 'Note' : 'Notes'}
          {#each section.noteRefs as n, i (n)}{i ? ', ' : ''}<a
              href="#sheet-note-{n}"
              onclick={e => goToNote(e, n)}>{n}</a
            >{/each}
        </span>
      {/if}
      {#if rulesFolds}
        <button
          type="button"
          class="sheet-rules-toggle"
          aria-expanded={rulesOpen}
          onclick={() => (rulesOpen = !rulesOpen)}
          >{rulesOpen ? 'Hide rules' : 'Show rules'}</button
        >
      {/if}
      {#if progress && progress.totalSlots > 0}
        <span class="sheet-section-progress" class:is-done={done}>
          {progress.filledSlots} of {progress.totalSlots}
        </span>
      {/if}
    </header>

    {#each runs as run, i (i)}
      {#if run.kind === 'heading'}
        <h4 class="sheet-heading">{run.text}</h4>
      {:else if run.kind === 'text'}
        {#if showRules}
          <div class="sheet-text" transition:slideFade={{ duration: 180 }}>
            {#each run.items as line, li (li)}
              <p>{line}</p>
            {/each}
          </div>
        {/if}
      {:else}
        {#if i === firstSlotRun}
          <div class="sheet-columns" aria-hidden="true">
            <span>#</span><span>Course</span><span>Term</span><span>Grade</span
            ><span>Units</span>
          </div>
        {/if}
        <ul class="sheet-slots">
          {#each run.slots as ref (ref.key)}
            <SheetSlotRow
              refSlot={ref}
              entry={degreeState.fill?.placed[ref.key]?.entry ?? null}
            />
          {/each}
        </ul>
      {/if}
    {/each}
  </section>
{/if}
