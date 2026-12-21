<script lang="ts">
  import Button from './ui/Button.svelte';
  import { getInlineSVG } from '../utils/iconPaths';
  import { appState } from '../core/state/appState.svelte';
  import { getComputedTerm, termName, termRank } from '../utils/typeGuards';
  import { AcademicTerm } from '../types/schedule';
  import EmptyState from './ui/EmptyState.svelte';
  import SelectedCourseItem from './SelectedCourseItem.svelte';
  import ClearAllSectionsButton from './ClearAllSectionsButton.svelte';
  import { sectionsOf } from '../utils/courseUtils';
  import { compareSelectedCourses } from './selectedCourseUtils';
  import type { SelectedCourse } from '../types/schedule';
  import type { Course } from '../types/types';
  import type { CourseSelectionService } from '../services/selection/CourseSelectionService';
  import { logger } from '../utils/logger';
  import { wizardState } from './wizardState.svelte';

  let {
    courseSelectionService,
    getIncompleteInfo,
    onOpenWizard,
    onBrowse,
  }: {
    courseSelectionService: CourseSelectionService;
    getIncompleteInfo: (sc: SelectedCourse) => {
      isIncomplete: boolean;
      message: string;
    };
    onBrowse: () => void;
    onOpenWizard: (course: Course) => void;
  } = $props();

  // Unscheduled (and unknown terms) sort last.
  const groups = $derived.by(() => {
    const sorted = [...appState.selectedCourses].sort(compareSelectedCourses);

    const byTerm = new Map<AcademicTerm | 'UNSCHEDULED', SelectedCourse[]>();
    for (const sc of sorted) {
      const term =
        (getComputedTerm(sc) as AcademicTerm | null) ?? 'UNSCHEDULED';
      if (!byTerm.has(term)) byTerm.set(term, []);
      byTerm.get(term)!.push(sc);
    }

    const sortedKeys = [...byTerm.keys()].sort(
      (a, b) => termRank(a) - termRank(b),
    );

    return sortedKeys.map(termKey => ({
      termKey,
      label: termKey === 'UNSCHEDULED' ? 'Unscheduled' : termName(termKey),
      courses: byTerm.get(termKey)!,
    }));
  });

  const hasSections = $derived(
    appState.selectedCourses.some(sc => sectionsOf(sc.selected).length > 0),
  );
  const isEmpty = $derived(appState.selectedCourses.length === 0);

  function handleRemove(course: Course): void {
    courseSelectionService
      .unselectCourse(course)
      .catch(err => logger.error('Failed to unselect course:', err));
  }
  function handleClearSections(course: Course): void {
    courseSelectionService
      .clearCourseComponents(course)
      .catch(err => logger.error('Failed to clear course components:', err));
  }
</script>

<!-- `display: contents` keeps the cards laid out as direct children of the
     scroll container. Inert while the section wizard covers the list, so Tab
     can't reach invisible cards (and scroll the wizard out of view). -->
<div class="schedule-course-list" inert={wizardState.isOpen}>
  {#if isEmpty}
    <div class="schedule-empty">
      <EmptyState icon="CALENDAR_PLUS" title="No courses selected yet">
        Add courses from the catalog, then choose sections to build your
        schedule.
      </EmptyState>
      <Button variant="secondary" onclick={onBrowse}
        >Browse classes {@html getInlineSVG(
          'CHEVRON_RIGHT',
          'inline-chevron',
        )}</Button
      >
    </div>
  {:else}
    {#each groups as group (group.termKey)}
      <div class="term-separator">
        <span class="term-separator-label">{group.label}</span>
        <span class="term-separator-line"></span>
      </div>
      {#each group.courses as sc (sc.course.id)}
        <SelectedCourseItem
          selectedCourse={sc}
          incompleteInfo={getIncompleteInfo(sc)}
          onOpenWizard={() => onOpenWizard(sc.course)}
          onRemove={() => handleRemove(sc.course)}
          onClearSections={() => handleClearSections(sc.course)}
        />
      {/each}
    {/each}
    {#if hasSections}
      <ClearAllSectionsButton {courseSelectionService} />
    {/if}
  {/if}
</div>
