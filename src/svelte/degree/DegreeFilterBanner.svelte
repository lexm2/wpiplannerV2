<script lang="ts">
  import Button from '../ui/Button.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import type { FilterService } from '../../services/filtering/FilterService';
  import type { DegreeBucketFilterCriteria } from '../../types/filters';
  import { degreePlanService } from '../../services/degree/degreePlanService';
  import { setPage } from '../../services/ui/uiState.svelte';

  let { filterService }: { filterService: FilterService } = $props();

  /**
   * The degree filter has no FilterPanel section - the Degree page sets it - so
   * without this the course list would be narrowed by something nothing on the
   * planner names. Says what it is filtering for, and clears it.
   */
  const criteria = $derived(
    filterService.getCriteria<DegreeBucketFilterCriteria>('degreeBucket'),
  );
</script>

{#if criteria}
  <div class="degree-filter-banner" role="status">
    <span class="degree-filter-banner-text">
      Showing courses that count toward
      <strong>{criteria.label ?? 'a sheet slot'}</strong>, minus ones already on
      your record or schedule
    </span>
    <Button
      variant="secondary"
      class="degree-filter-banner-back"
      onclick={() => setPage('degree')}>Back to Degree</Button
    >
    <IconButton
      id="degree-filter-clear"
      icon="X"
      class="degree-filter-banner-clear"
      title="Stop filtering by this slot"
      label="Clear the slot filter"
      onclick={() => degreePlanService.endBrowse()}
    />
  </div>
{/if}
