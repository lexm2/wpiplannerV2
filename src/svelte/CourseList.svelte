<script lang="ts">
  import TermBadge from './ui/TermBadge.svelte';
  import TermSections from './TermSections.svelte';
  import badges from '../styles/components/badges.module.css';
  import listStyles from '../styles/components/course-list.module.css';
  import { appState } from '../core/state/appState.svelte';
  import { uiState } from '../services/ui/uiState.svelte';
  import { getInlineSVG } from '../utils/iconPaths';
  import { termName } from '../utils/typeGuards';
  import { courseListState } from './courseListState.svelte';
  import { buildCourseView, TERM_STATUS_TITLES } from './courseView';
  import { expandedTerm, toggleTerm, termFlip } from './termExpansion.svelte';
  import { infiniteScroll } from './infiniteScroll';
  import type { Course } from '../types/types';
  import type { FilterService } from '../services/filtering/FilterService';
  import type { CourseSelectionService } from '../services/selection/CourseSelectionService';
  import type { ProfileStateManager } from '../core/state/ProfileStateManager';
  import { logger } from '../utils/logger';
  import { openDrawer } from './drawerState.svelte';
  import { showConfirm } from './modals/modalState.svelte';
  import { crossListedTwin } from '../utils/courseUtils';
  import EmptyResults from './EmptyResults.svelte';

  let {
    filtered,
    filterService,
    courseSelectionService,
    profileStateManager,
  }: {
    filtered: Course[];
    filterService: FilterService;
    courseSelectionService: CourseSelectionService;
    profileStateManager: ProfileStateManager;
  } = $props();

  const view = $derived(uiState.currentView);

  const orders = [
    'Code ascending',
    'Code descending',
    'Name A–Z',
    'Name Z–A',
  ] as const;
  type Order = (typeof orders)[number] | 'Relevance';
  const searching = $derived(filterService.hasFilter('searchText'));
  const options = $derived<readonly Order[]>(
    searching ? ['Relevance', ...orders] : orders,
  );
  let browseOrder = $state<Order>(orders[0]);
  // An order picked during a search is assigned over this and lasts until the
  // search is cleared: each search starts on relevance, and the catalog comes
  // back in the order it was in.
  let order = $derived<Order>(searching ? 'Relevance' : browseOrder);
  const nextOrder = $derived(
    options[(options.indexOf(order) + 1) % options.length],
  );

  function compareCode(a: Course, b: Course): number {
    return (
      a.departmentAbbr.localeCompare(b.departmentAbbr) ||
      a.number.localeCompare(b.number)
    );
  }

  // Sort the entire result set before paging, leaving search rankings intact.
  const sorted = $derived.by(() => {
    if (order === 'Relevance') return filtered;
    return [...filtered].sort((a, b) => {
      switch (order) {
        case 'Code descending':
          return compareCode(b, a);
        case 'Name A–Z':
          return a.name.localeCompare(b.name) || compareCode(a, b);
        case 'Name Z–A':
          return b.name.localeCompare(a.name) || compareCode(a, b);
        default:
          return compareCode(a, b);
      }
    });
  });

  const displayed = $derived(sorted.slice(0, courseListState.shownCount));
  const hasMore = $derived(sorted.length > courseListState.shownCount);

  const courseCount = $derived(
    `${sorted.length.toLocaleString()} course${sorted.length === 1 ? '' : 's'}`,
  );
  const footerText = $derived(
    hasMore
      ? `Showing ${displayed.length.toLocaleString()} of ${courseCount}`
      : courseCount,
  );

  // What the result set is "of": the filter criteria plus which departments
  // are loaded. Keyed on this rather than on `sorted`, whose identity also
  // changes on a data refresh and, with a conflict filter on, on every
  // selection change, neither of which should throw the reader back to the
  // first page.
  const resultKey = $derived(
    JSON.stringify([
      order,
      filterService
        .getActiveFilters()
        .map(f => [f.id, f.criteria])
        .sort(([a], [b]) => String(a).localeCompare(String(b))),
      appState.loadedDepartments.map(d => d.abbreviation),
    ]),
  );

  // A new result set starts at the top; without this, clearing a filter after
  // scrolling deep renders every match at once. Pre, so the first render of
  // the new results is already paged.
  $effect.pre(() => {
    resultKey;
    courseListState.resetPaging();
  });

  // Wrapped to bind `this`, named so the action keeps one identity across renders.
  function showMore(): void {
    courseListState.showMore();
  }

  // Per-course view models (term availability + deduped section badges), memoized
  // on Course identity. See courseView.ts.
  const courseViews = $derived(displayed.map(buildCourseView));

  function selectCourse(course: Course, event: MouseEvent): void {
    const badge = (event.target as Element).closest<HTMLElement>(
      '[data-section-badge][data-crn]',
    );
    courseListState.selectedCourse = course;
    if (badge) {
      // The whole badge opens the section, but only its number is a button.
      badge.querySelector('button')?.focus({ preventScroll: true });
      courseListState.sectionTarget = { crn: Number(badge.dataset.crn) };
    }
    // Where the details panel is hidden, bring it in to show the course.
    openDrawer('details');
  }

  function termSectionsLabel(term: string, course: Course): string {
    return `${termName(term, 'long')} sections of ${courseLabel(course)}`;
  }

  const courseLabel = (course: Course) =>
    `${course.departmentAbbr}${course.number}`;

  function toggleSelect(course: Course): void {
    if (!appState.selectedById.has(course.id)) {
      const twin = crossListedTwin(
        course,
        appState.selectedCourses.map(sc => sc.course),
      );
      if (twin) {
        const code = courseLabel(course);
        const twinCode = courseLabel(twin);
        showConfirm({
          title: 'Same class already selected',
          message: `${code} is the same class as ${twinCode}, which you have already selected.\nAdding both would count its credits twice.`,
          confirmLabel: 'Add anyway',
          onConfirm: () => select(course),
        });
        return;
      }
    }
    select(course);
  }

  function select(course: Course): void {
    // The service drives appState.selectedById, so the button state below
    // (isSelected) updates reactively - no optimistic DOM patching needed.
    courseSelectionService.toggleCourseSelection(course).catch(error => {
      logger.error('Failed to toggle course selection:', error);
    });
  }

  function toggleBookmark(courseId: string, isBookmarked: boolean): void {
    try {
      if (isBookmarked) profileStateManager.unbookmarkCourse(courseId);
      else profileStateManager.bookmarkCourse(courseId);
    } catch (error) {
      logger.error('Failed to toggle bookmark:', error);
    }
  }
</script>

<!-- The course's own button: Enter or Space opens its details. Mouse users can
     press anywhere on the row; the row's click handler does the same. -->
{#snippet codeButton(course: Course)}
  <button
    type="button"
    class={listStyles['course-code']}
    data-open-btn
    aria-label="{courseLabel(course)} {course.name}"
    aria-current={courseListState.selectedCourseId === course.id
      ? 'true'
      : undefined}>{courseLabel(course)}</button
  >
{/snippet}

{#snippet capacityBadge()}
  <span class={badges.badge} data-status="full">At capacity</span>
{/snippet}

{#snippet rowButtons(
  course: Course,
  isSelected: boolean,
  isBookmarked: boolean,
)}
  <button
    type="button"
    class={[
      listStyles['course-select-btn'],
      { [listStyles['selected']]: isSelected },
    ]}
    data-select-btn
    title={isSelected ? 'Remove from selection' : 'Add to selection'}
    aria-label="{isSelected ? 'Remove' : 'Add'} {courseLabel(
      course,
    )} {isSelected ? 'from' : 'to'} selection"
    onclick={e => {
      e.stopPropagation();
      toggleSelect(course);
    }}
    >{@html isSelected
      ? getInlineSVG('CHECK', 'check-icon')
      : getInlineSVG('PLUS', 'plus-icon')}</button
  >
  <button
    type="button"
    class={[
      listStyles['course-bookmark-btn'],
      { [listStyles['bookmarked']]: isBookmarked },
    ]}
    title={isBookmarked ? 'Remove bookmark' : 'Add bookmark'}
    aria-label="{isBookmarked
      ? 'Remove bookmark from'
      : 'Bookmark'} {courseLabel(course)}"
    onclick={e => {
      e.stopPropagation();
      toggleBookmark(course.id, isBookmarked);
    }}
    >{@html isBookmarked
      ? getInlineSVG('BOOKMARK_FILLED', 'bookmark-icon')
      : getInlineSVG('BOOKMARK', 'bookmark-icon')}</button
  >
{/snippet}

<div class={listStyles['results-heading']}>
  <h2>Course catalog</h2>
  <button
    type="button"
    aria-label="Sort: {order}"
    title="Sort by {nextOrder}"
    onclick={() => {
      if (searching) order = nextOrder;
      else browseOrder = nextOrder;
    }}
  >
    Sort:
    {#if order === 'Code ascending' || order === 'Code descending'}
      Code
      <span aria-hidden="true" data-ascending={order === 'Code ascending'}>
        {@html getInlineSVG('SORT_DESCENDING')}
      </span>
    {:else}
      {order}
    {/if}
  </button>
</div>
{#if appState.loadedDepartments.length === 0}
  <div class="empty-state">Loading courses...</div>
{:else if displayed.length === 0}
  <EmptyResults {filterService} />
{:else if view === 'grid'}
  <div class={listStyles['course-grid']}>
    {#each courseViews as cv (cv.course.id)}
      {@const course = cv.course}
      {@const isSelected = appState.selectedById.has(course.id)}
      {@const isBookmarked = appState.bookmarkedIds.has(course.id)}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the click is a mouse convenience; the course code button is the keyboard route) -->
      <div
        class={[
          listStyles['course-card'],
          {
            [listStyles['selected']]: isSelected,
            [listStyles['active']]:
              courseListState.selectedCourseId === course.id,
          },
        ]}
        data-course-id={course.id}
        data-active={courseListState.selectedCourseId === course.id
          ? ''
          : undefined}
        onclick={event => selectCourse(course, event)}
      >
        <div class={listStyles['course-card-header']}>
          <!-- Code above name, buttons stacked at the right: the same layout
               the list rows take at phone widths. -->
          <div class={listStyles['course-card-info']}>
            <div class={listStyles['course-code-row']}>
              {@render codeButton(course)}
              {#if cv.hasWarning}{@render capacityBadge()}{/if}
            </div>
            <div class={listStyles['course-title-main']}>{course.name}</div>
          </div>
          <div class={listStyles['course-card-buttons']}>
            {@render rowButtons(course, isSelected, isBookmarked)}
          </div>
        </div>
      </div>
    {/each}
  </div>
{:else}
  <div class={listStyles['course-list']}>
    {#each courseViews as cv (cv.course.id)}
      {@const course = cv.course}
      {@const isSelected = appState.selectedById.has(course.id)}
      {@const isBookmarked = appState.bookmarkedIds.has(course.id)}
      {@const open = cv.sectionsByTerm.get(expandedTerm.get(course.id) ?? '')}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the click is a mouse convenience; the course code button is the keyboard route) -->
      <div
        class={[
          listStyles['course-item'],
          {
            [listStyles['selected']]: isSelected,
            [listStyles['active']]:
              courseListState.selectedCourseId === course.id,
          },
        ]}
        data-course-id={course.id}
        data-course-item
        data-active={courseListState.selectedCourseId === course.id
          ? ''
          : undefined}
        onclick={event => selectCourse(course, event)}
        use:termFlip={open?.term}
      >
        <div class={listStyles['course-header']}>
          {@render rowButtons(course, isSelected, isBookmarked)}
          {@render codeButton(course)}
          <div class={listStyles['course-name']}>{course.name}</div>
          <div class={listStyles['course-sections']}>
            {#if cv.hasWarning}{@render capacityBadge()}{/if}
            {#each cv.terms as t (t.term)}
              <TermBadge
                term={t.term}
                label={termSectionsLabel(t.term, course)}
                status={t.status}
                expanded={open?.term === t.term}
                title={TERM_STATUS_TITLES[t.status]}
                onclick={e => toggleTerm(e, course.id, t.term)}
              />
            {/each}
          </div>
        </div>
        {#if open}
          <!-- Keyed so each term gets its own nodes: termExpansion tracks a fading panel by its element. -->
          {#key open.term}
            <TermSections sections={open} courseLabel={courseLabel(course)} />
          {/key}
        {/if}
      </div>
    {/each}
  </div>
{/if}

{#if sorted.length > 0}
  <!-- How much of the result set is on screen; live so it reaches a screen reader. -->
  <div
    class={listStyles['list-footer']}
    data-list-footer
    role="status"
    aria-live="polite"
  >
    {footerText}
  </div>
  {#if hasMore}
    <!-- Mounted only while more remains; unmounting disarms the observer. -->
    <div
      data-load-sentinel
      aria-hidden="true"
      use:infiniteScroll={showMore}
    ></div>
  {/if}
{/if}
