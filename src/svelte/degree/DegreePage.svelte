<script lang="ts">
  import { untrack } from 'svelte';
  import type { DegreeImportService } from '../../services/degree/degreeImportService';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import { uiState } from '../../services/ui/uiState.svelte';
  import { listStacked } from '../phoneLayout.svelte';
  import Button from '../ui/Button.svelte';
  import SidePanel from '../SidePanel.svelte';
  import { PANEL_WIDTHS } from '../panelWidths';
  import { courseDrag } from './courseDrag.svelte';
  import { degreeState } from './degreeState.svelte';
  import CourseList from './CourseList.svelte';
  import PdfSheet from './PdfSheet.svelte';
  import SheetBar from './SheetBar.svelte';
  import SheetPrompt from './SheetPrompt.svelte';
  import SheetStatus from './SheetStatus.svelte';

  let { degreeImportService }: { degreeImportService: DegreeImportService } =
    $props();

  let pdf = $state<PdfSheet>();
  const view = $derived(degreeState.view);
  // Not view.sheet: view is a new object after every placement, and whatever
  // follows it would draw the PDF again each time.
  const sheet = $derived(degreeState.activeSheet);
  const here = $derived(uiState.currentPage === 'degree');

  // The page stays mounted while another page shows, so what it needs is
  // fetched when it is first in use: its tab is open, or a saved record means
  // a sheet is wanted.
  $effect(() => {
    const inUse = here || degreeState.record !== null;
    // Tracked, so a choice that changes or a download that ends is acted on.
    void degreeState.choice;
    void degreeState.indexStatus;
    void degreeState.sheet;
    untrack(() => degreeSheetService.ensureLoaded(inUse));
  });

  // A course in hand is forgotten about by the time the student is back.
  $effect(() => {
    if (!here) degreeState.hold(null);
  });

  const dragged = $derived(
    degreeState.entries.find(e => e.key === courseDrag.entryKey),
  );
</script>

<!-- The list comes first where it stands left of the sheet and last where it
     is a strip below, so tab order matches the page. -->
{#if sheet && !listStacked.current}
  <!-- .degree-list is on the panel, not its scroller: courseDrag looks for
       it, so a drop on the resize seam counts as one on the list. -->
  <SidePanel
    class="degree-list"
    label="Courses to place"
    config={PANEL_WIDTHS.degreeRail}
    edge="right"
    resizeLabel="Resize the course list"
  >
    <CourseList />
  </SidePanel>
{/if}
<div class="degree-main">
  <SheetBar {degreeImportService} onPan={direction => pdf?.pan(direction)} />
  {#if sheet}
    <SheetStatus {sheet} />
    <PdfSheet {sheet} bind:this={pdf} />
    {#if listStacked.current}
      <section
        class="degree-list degree-list-strip"
        aria-label="Courses to place"
      >
        <CourseList />
      </section>
    {/if}
  {:else if view.kind === 'pick'}
    <SheetPrompt choice={view} />
  {:else if view.kind === 'loading'}
    <p class="degree-note degree-prose" role="status">
      Loading the tracking sheet...
    </p>
  {:else if view.kind === 'error'}
    <div class="degree-prose" role="alert">
      <p class="degree-error">{view.message}</p>
      <Button variant="primary" onclick={() => degreeSheetService.retry()}
        >Try again</Button
      >
    </div>
  {/if}
</div>

{#if dragged}
  <div
    class="course-ghost is-{dragged.source}"
    class:touch-ghost={courseDrag.touch}
    aria-hidden="true"
    style:left="{courseDrag.x}px"
    style:top="{courseDrag.y}px"
  >
    {dragged.code}
  </div>
{/if}
