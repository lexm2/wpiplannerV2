<script lang="ts">
  import { appState } from '../core/state/appState.svelte';
  import IconButton from './ui/IconButton.svelte';
  import type { FilterService } from '../services/filtering/FilterService';

  let {
    filterService,
    onFilter,
  }: {
    filterService: FilterService;
    onFilter: () => void;
  } = $props();

  // getFilterCount / hasFilter read the FilterService's SvelteMap (and
  // appState.activeSchedule is a rune), so these $derived recompute on their
  // own - no dependency trick needed.
  const filterCount = $derived(
    filterService.getFilterCount(appState.activeSchedule?.year),
  );
  const hasNonDefault = $derived(filterCount > 0);
  const bookmarkOn = $derived(filterService.hasFilter('bookmark'));

  function toggleBookmark(): void {
    if (filterService.hasFilter('bookmark')) {
      filterService.removeFilter('bookmark');
    } else {
      filterService.addFilter('bookmark', { showBookmarkedOnly: true });
    }
  }
</script>

<div class="filter-buttons">
  <IconButton
    id="filter-btn"
    class={{ active: hasNonDefault }}
    title={hasNonDefault
      ? `${filterCount} filter${filterCount === 1 ? '' : 's'} active - Click to modify`
      : 'Filter courses'}
    label="Filter courses"
    onclick={onFilter}
    icon="FILTER_FILLED"
  />
  <IconButton
    id="bookmark-filter-btn"
    title={bookmarkOn ? 'Show all courses' : 'Show bookmarked only'}
    label="Show bookmarked courses only"
    aria-pressed={bookmarkOn}
    onclick={toggleBookmark}
    icon={bookmarkOn ? 'BOOKMARK_FILLED' : 'BOOKMARK'}
  />
</div>
