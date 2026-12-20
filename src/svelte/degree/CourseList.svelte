<script lang="ts">
  import { appState } from '../../core/state/appState.svelte';
  import { LIST } from '../../services/degree/sheet/fillSheet';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import { statusWords } from '../../services/degree/sheet/writing';
  import { listStacked } from '../phoneLayout.svelte';
  import Button from '../ui/Button.svelte';
  import Disclosure from '../ui/Disclosure.svelte';
  import { courseDrag, draggableCourse } from './courseDrag.svelte';
  import { degreeState } from './degreeState.svelte';
  import { courseElement, refocusAfter } from './focusHelpers';
  import { pickUp } from './placing';

  /** The student's courses that are not in a box yet, schedule first. */
  const courses = $derived(degreeState.fill?.list ?? []);
  const groups = $derived(
    [
      {
        id: 'schedule',
        label: 'Your schedule',
        items: courses.filter(e => e.source === 'schedule'),
      },
      {
        id: 'workday',
        label: 'Workday',
        items: courses.filter(e => e.source !== 'schedule'),
      },
    ].filter(g => g.items.length),
  );
  const scheduled = $derived(courses.filter(e => e.source === 'schedule'));

  let autofillButton = $state<HTMLElement | null>(null);

  /** The button goes once nothing is left to place; focus then follows a course. */
  function autofill(): void {
    const first = scheduled[0]?.key;
    degreeSheetService.autofill();
    void refocusAfter(
      () => autofillButton?.querySelector('button'),
      () => (first ? courseElement(first) : null),
    );
  }
</script>

{#snippet controls()}
  <h2 class="degree-list-title">
    {listStacked.current ? 'Courses to place' : 'To place'}
    <span class="degree-list-count">{courses.length}</span>
  </h2>
  {#if scheduled.length}
    <div class="degree-autofill" bind:this={autofillButton}>
      <Button
        compact={listStacked.current}
        variant={listStacked.current ? 'quiet' : 'secondary'}
        icon="WAND"
        title="Place the scheduled courses that have one certain spot on the sheet"
        onclick={autofill}>Autofill</Button
      >
    </div>
  {/if}
{/snippet}

{#if listStacked.current}
  <div class="degree-tray-header">
    {@render controls()}
  </div>
{/if}
<div
  class="degree-pane degree-list-inner"
  class:is-target={courseDrag.target === LIST}
>
  {#if !listStacked.current}{@render controls()}{/if}
  {#each groups as group (group.id)}
    <section class="degree-list-group" aria-labelledby="degree-list-{group.id}">
      <h3 class="degree-list-group-title" id="degree-list-{group.id}">
        {group.label}
      </h3>
      {#each group.items as entry (entry.key)}
        <button
          type="button"
          class="course-tile is-{entry.source}"
          class:is-held={degreeState.held?.key === entry.key}
          class:is-dragged={courseDrag.entryKey === entry.key}
          data-entry-key={entry.key}
          aria-pressed={degreeState.held?.key === entry.key}
          aria-label="{entry.code}, {entry.title}, {statusWords(entry)}"
          onclick={e => pickUp(entry.key, e.detail === 0)}
          use:draggableCourse={entry.key}
        >
          <span class="course-tile-top">
            <span class="course-tile-code">{entry.code}</span>
            <span class="course-tile-term">{entry.termLabel ?? ''}</span>
          </span>
          <span class="course-tile-title">{entry.title}</span>
        </button>
      {/each}
    </section>
  {:else}
    <p class="degree-note degree-list-empty">
      {#if appState.selectedCourses.length === 0}
        Courses you add to your schedule show up here to place.
      {:else}
        Every course is on the sheet.
      {/if}
    </p>
  {/each}
  {#if !degreeState.record}
    <Disclosure
      class="degree-import-help"
      label="Fill in courses you've finished"
    >
      <ol>
        <li>
          Open <a
            href="https://wd5.myworkday.com/wpi/d/task/2998$43459.htmld"
            target="_blank"
            rel="noopener noreferrer">View My Academic Progress</a
          > in Workday.
        </li>
        <li>
          Click <strong>Export to Excel</strong> at the top right of the page.
        </li>
      </ol>
      <Button
        disabled={degreeState.status === 'parsing'}
        onclick={() => document.getElementById('degree-import-file')?.click()}
        >Choose the file</Button
      >
      <p>
        You can also drop it anywhere on the page. Courses you're registered for
        go in a schedule too.
      </p>
      <p>The file is read in your browser and never uploaded.</p>
    </Disclosure>
  {/if}
</div>
