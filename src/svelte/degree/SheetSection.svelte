<script lang="ts">
  import type { SectionBlock } from '../../services/degree/sheet/sheetLayout';
  import type { SheetSlotRef } from '../../services/degree/sheet/sheetAccepts';
  import { degreeState } from './degreeState.svelte';
  import SheetSlotRow from './SheetSlotRow.svelte';

  let { block }: { block: SectionBlock } = $props();

  const section = $derived(block.section);
  const id = $derived(
    `sheet-section-${section.id}${block.continued ? '-continued' : ''}`,
  );
  const progress = $derived(degreeState.fill?.progress[section.id]);
  const done = $derived(
    !!progress &&
      progress.totalSlots > 0 &&
      progress.filledSlots >= progress.totalSlots,
  );

  type Run =
    | { kind: 'heading'; text: string }
    | { kind: 'text'; items: string[]; index: number }
    | { kind: 'slots'; slots: SheetSlotRef[] };

  /** Text lines worth a "Show more": the first is always shown. */
  const COLLAPSE_AFTER_LINES = 3;
  const CHARS_PER_LINE = 60;

  const linesOf = (items: string[]): number =>
    items.reduce(
      (n, t) => n + Math.max(1, Math.ceil(t.length / CHARS_PER_LINE)),
      0,
    );

  const runs = $derived.by<Run[]>(() => {
    const refs = degreeState.slotRefs?.get(section.id) ?? [];
    // Slots before this block's slice (the first half of a split section) use up refs.
    let next = section.content
      .slice(0, block.from)
      .filter(item => item.type === 'slot').length;
    const out: Run[] = [];
    let textRuns = 0;
    for (const item of section.content.slice(block.from, block.to)) {
      const last = out[out.length - 1];
      if (item.type === 'heading') {
        out.push({ kind: 'heading', text: item.text });
      } else if (item.type === 'text') {
        const text = item.text;
        if (last?.kind === 'text') last.items.push(text);
        else out.push({ kind: 'text', items: [text], index: textRuns++ });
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

  /** Which long text runs the reader opened. Transient. */
  const opened = $state<Record<number, boolean>>({});
  const shown = (run: Extract<Run, { kind: 'text' }>): string[] =>
    opened[run.index] || linesOf(run.items) <= COLLAPSE_AFTER_LINES
      ? run.items
      : run.items.slice(0, 1);
  const collapsible = (run: Extract<Run, { kind: 'text' }>): boolean =>
    linesOf(run.items) > COLLAPSE_AFTER_LINES;

  function goToNote(e: MouseEvent, n: number): void {
    e.preventDefault();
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
    class:is-continued={block.continued}
    class:is-split={block.split && !block.continued}
    class:in-group={section.group !== undefined}
    aria-labelledby={id}
  >
    <header class="sheet-section-head">
      <h3 class="sheet-section-title" {id}>
        {section.title}{#if block.continued}<span
            class="sheet-section-continued">(continued)</span
          >{/if}
        {#if section.units && !block.continued}<span class="sheet-section-units"
            >({section.units})</span
          >{/if}
      </h3>
      {#if section.noteRefs?.length && !block.continued}
        <span class="sheet-section-notes">
          {section.noteRefs.length === 1 ? 'Note' : 'Notes'}
          {#each section.noteRefs as n, i (n)}{i ? ', ' : ''}<a
              href="#sheet-note-{n}"
              onclick={e => goToNote(e, n)}>{n}</a
            >{/each}
        </span>
      {/if}
      {#if progress && !block.continued && progress.totalSlots > 0}
        <span class="sheet-section-progress" class:is-done={done}>
          {progress.filledSlots} of {progress.totalSlots}
        </span>
      {/if}
    </header>

    {#each runs as run, i (i)}
      {#if run.kind === 'heading'}
        <h4 class="sheet-heading">{run.text}</h4>
      {:else if run.kind === 'text'}
        <div class="sheet-text">
          {#each shown(run) as line, li (li)}
            <p>{line}</p>
          {/each}
          {#if collapsible(run)}
            <button
              type="button"
              class="sheet-text-toggle"
              aria-expanded={!!opened[run.index]}
              onclick={() => (opened[run.index] = !opened[run.index])}
              >{opened[run.index] ? 'Show less' : 'Show more'}</button
            >
          {/if}
        </div>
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
