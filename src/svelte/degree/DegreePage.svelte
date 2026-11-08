<script lang="ts">
  import { untrack } from 'svelte';
  import type { DegreeImportService } from '../../services/degree/degreeImportService';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import { uiState } from '../../services/ui/uiState.svelte';
  import { degreeState } from './degreeState.svelte';
  import DegreeImport from './DegreeImport.svelte';
  import DegreeSummary from './DegreeSummary.svelte';
  import SheetHeader from './SheetHeader.svelte';
  import SheetPicker from './SheetPicker.svelte';
  import TrackingSheetView from './TrackingSheetView.svelte';
  import UnassignedRail from './UnassignedRail.svelte';
  import ToPlaceList from './ToPlaceList.svelte';
  import { railStacked } from '../phoneLayout.svelte';
  import SidePanel from '../SidePanel.svelte';
  import { PANEL_WIDTHS } from '../panelWidths';

  let { degreeImportService }: { degreeImportService: DegreeImportService } =
    $props();

  const view = $derived(degreeState.view);

  // The page stays mounted while another page shows, so what it needs is
  // fetched when it is first in use: its tab is open, or a saved record means
  // a sheet is wanted.
  $effect(() => {
    const inUse =
      uiState.currentPage === 'degree' || degreeState.record !== null;
    // Tracked, so a choice that changes or a download that ends is acted on.
    void degreeState.choice;
    void degreeState.indexStatus;
    void degreeState.sheet;
    untrack(() => degreeSheetService.ensureLoaded(inUse));
  });
</script>

{#if view.kind === 'sheet'}
  <!-- Two independently-scrolling panes so the rail stays reachable while the
       sheet scrolls. The rail leads in the DOM because it leads visually;
       keeping the two orders together is what makes tab order match the page. -->
  <div class="degree-shell">
    <!-- .degree-rail stays on the panel, not the scroller: courseDrag resolves
         the rail target with closest('.degree-rail'), so a drop on the resize
         seam still counts as a drop on the rail. .degree-pane goes on the
         scroller inside, which is what dragAutoScroll edge-scrolls.
         Below 992px, where the rail could only stack above the sheet as a
         cramped second scroller, ToPlaceList at the top of the one scroller
         stands in for it. -->
    {#if !railStacked.current}
      <SidePanel
        class="degree-rail"
        label="Courses to place"
        config={PANEL_WIDTHS.degreeRail}
        edge="right"
        resizeLabel="Resize the To place rail"
      >
        <div class="degree-pane degree-side-scroll">
          <UnassignedRail />
        </div>
      </SidePanel>
    {/if}
    <div class="degree-pane degree-main">
      <div class="degree-content">
        {#if railStacked.current}
          <ToPlaceList />
        {/if}
        <SheetHeader
          sheet={view.sheet}
          workday={view.workday}
          {degreeImportService}
        />
        <DegreeSummary />
        <TrackingSheetView sheet={view.sheet} />
      </div>
    </div>
  </div>
{:else if view.kind === 'loading'}
  <div class="degree-pane degree-main">
    <div class="degree-content degree-content-narrow">
      <p class="degree-dropzone-status" role="status">
        Loading the tracking sheet...
      </p>
    </div>
  </div>
{:else if view.kind === 'error'}
  <div class="degree-pane degree-main">
    <div class="degree-content degree-content-narrow">
      <p class="degree-dropzone-error" role="alert">{view.message}</p>
      <div class="degree-error-actions">
        <button
          type="button"
          class="btn btn-primary"
          onclick={() => degreeSheetService.retry()}>Try again</button
        >
        <button
          type="button"
          class="btn btn-secondary"
          onclick={() => degreeSheetService.selectSheet(null)}
          >Choose another sheet</button
        >
      </div>
    </div>
  </div>
{:else}
  <div class="degree-pane degree-main">
    <!-- The import state is a reading column, not a dashboard: it keeps the
         narrow width the sheet gives up. -->
    <div class="degree-content degree-content-narrow">
      <DegreeImport {degreeImportService} />
      <section class="degree-pick" aria-labelledby="degree-pick-title">
        <h3 id="degree-pick-title">Or pick your tracking sheet</h3>
        <p class="degree-pick-hint">
          See WPI's checklist for your program and class year, and place the
          courses in your schedule on it. Import your Workday progress later to
          fill in what you have completed.
        </p>
        <SheetPicker
          submitLabel="Show this sheet"
          onPick={id => degreeSheetService.selectSheet(id)}
        />
      </section>
    </div>
  </div>
{/if}
