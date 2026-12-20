<script lang="ts">
  import { getInlineSVG } from '../utils/iconPaths';
  import styles from '../styles/components/right-panel.module.css';
  import { untrack } from 'svelte';
  import { wizardState } from './wizardState.svelte';
  import { historyFrozen } from './historyLock';
  import { wizardScrollLock } from './wizardScrollLock';
  import type { PageId } from '../types/uiState';
  import type { Course } from '../types/types';
  import type { SelectedCourse } from '../types/schedule';
  import type { ServiceContainer } from '../bootstrap/ServiceContainer';
  import {
    uiState,
    setPage,
    openModal,
    showAppError,
  } from '../services/ui/uiState.svelte';
  import { appState } from '../core/state/appState.svelte';
  import { modalState } from './modals/modalState.svelte';
  import { componentWizardService } from '../services/scheduling/componentWizardService';
  import { localEventService } from '../services/scheduling/localEventService';
  import { fileDropTarget } from './fileDropTarget';
  import { tutorialOverlayState } from './tutorial/tutorialOverlayState.svelte';
  import { isWorkbook } from '../services/degree/degreeImportService';
  import { fade } from 'svelte/transition';
  import { dur } from './transitions';
  import { sectionInfoService } from '../services/scheduling/sectionInfoService';
  import { autoScheduleService } from '../services/scheduling/autoScheduleService';
  import { timestampState } from './timestampState.svelte';
  import { installAppEffects } from './appEffects.svelte';
  import { installPageSwipe } from './pageSwipe.svelte';
  import { DebouncedOperation } from '../utils/RequestCancellation';

  import DepartmentSidebar from './DepartmentSidebar.svelte';
  import SearchBar from './SearchBar.svelte';
  import FilterButtons from './FilterButtons.svelte';
  import CourseList from './CourseList.svelte';
  import DegreeFilterBanner from './degree/DegreeFilterBanner.svelte';
  import DegreeProjectNote from './DegreeProjectNote.svelte';
  import SelectedCoursesPanel from './SelectedCoursesPanel.svelte';
  import { courseListState } from './courseListState.svelte';
  import { createCatalogResults } from './catalogResults.svelte';
  import CatalogOverview from './CatalogOverview.svelte';
  import CourseDescription from './CourseDescription.svelte';
  import PageTabs from './PageTabs.svelte';
  import UndoRedoButtons from './UndoRedoButtons.svelte';
  import ThemeSelector from './ThemeSelector.svelte';
  import SettingsMenu from './SettingsMenu.svelte';
  import CalendarEventsButton from './CalendarEventsButton.svelte';
  import ScheduleSidebar from './ScheduleSidebar.svelte';
  import WizardHost from './WizardHost.svelte';
  import AutoScheduleControls from './AutoScheduleControls.svelte';
  import ScheduleGrids from './schedule/ScheduleGrids.svelte';
  import DegreePage from './degree/DegreePage.svelte';
  import SidePanel from './SidePanel.svelte';
  import DrawerToggle from './DrawerToggle.svelte';
  import ErrorBanner from './ErrorBanner.svelte';
  import { PANEL_WIDTHS, applyStoredPanelWidths } from './panelWidths';
  import { logger } from '../utils/logger';

  // Restore any saved sidebar widths before first paint to avoid a layout flash.
  applyStoredPanelWidths();

  let { services }: { services: ServiceContainer } = $props();

  // `services` is a stable singleton container (built once in main.ts), so this
  // one-time construction reads it non-reactively; untrack makes that explicit.
  const debouncedSearch = untrack(
    () => new DebouncedOperation(services.operationManager, 'search', 300),
  );

  // Page region display: keep BOTH pages mounted and toggle display off
  // uiState.currentPage. {#if} is avoided so a page's reactive child components
  // are never torn down on a page switch.
  const currentPage = $derived(uiState.currentPage);
  // A file drag is over the window.
  let fileDropActive = $state(false);
  // Not under a modal (some take files of their own) or a tutorial, whose steps
  // are built on the schedule an import would switch away from.
  const takesFiles = $derived(
    uiState.openModals.length === 0 &&
      !tutorialOverlayState.step &&
      appState.loadedDepartments.length > 0,
  );

  function importFile(file: File): void {
    if (isWorkbook(file))
      void services.degreeImportService.importFromFile(file);
    else void localEventService.importFile(file);
  }

  const scheduleName = $derived(appState.activeSchedule?.name ?? 'Schedule');

  function handleUndo(): void {
    if (historyFrozen()) return;
    services.profileStateManager.undo().catch(error => {
      logger.error('Undo failed:', error);
      showAppError('Failed to undo. Please try again.');
    });
  }

  function handleRedo(): void {
    if (historyFrozen()) return;
    services.profileStateManager.redo().catch(error => {
      logger.error('Redo failed:', error);
      showAppError('Failed to redo. Please try again.');
    });
  }

  // Each page has its own <main>, and only the current page's is displayed, so
  // the link's target depends on the page. Focus there puts the next Tab on the
  // page's first control (the search box, on Classes).
  function skipToMain(e: MouseEvent): void {
    e.preventDefault();
    const page = uiState.currentPage;
    document
      .querySelector<HTMLElement>(`:is(#${page}-page main, main#${page}-page)`)
      ?.focus();
  }

  function openFilterModal(): void {
    modalState.filter = { mode: 'filter' };
    openModal('filter-modal');
  }

  function openSchedulePicker(): void {
    openModal('schedule-picker');
  }

  function switchToPageView(page: PageId): void {
    if (page !== 'schedule') {
      // The wizard belongs to the planner/schedule flow; close it when
      // switching to the classes/planner or degree page.
      componentWizardService.closeComponentWizard();
    }
    setPage(page);
  }

  function handleKeydown(e: KeyboardEvent): void {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    // Undo would change the schedule hidden behind the modal or the wizard, or
    // the one a tutorial step is built on.
    if (uiState.openModals.length > 0 || historyFrozen()) return;
    // Leave text fields their own native undo.
    const target = e.target as Element | null;
    if (target?.closest?.('input, textarea, select, [contenteditable]')) return;
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) {
      e.preventDefault();
      handleUndo();
    } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
      e.preventDefault();
      handleRedo();
    }
  }

  // Global side-effect bridges (activation->year filter, page-nav->filter reset,
  // selection->color/auto-schedule, data-load->service sync, active-schedule->
  // tutorial). Extracted to keep this root as pure composition; runs once here so
  // the effects register in this component's scope. Untracked for the same reason
  // as debouncedSearch above: one-time wiring off the stable singleton container.
  untrack(() => installAppEffects(services));

  // Swiping sideways between pages on a phone. Its callbacks read the page
  // when a swipe happens, so the effect itself tracks nothing and runs once.
  $effect(() => installPageSwipe(() => uiState.currentPage, switchToPageView));

  // Open at the course title unless a section badge requested a specific card.
  let descriptionEl = $state<HTMLElement | null>(null);
  $effect(() => {
    courseListState.selectedCourseId;
    const card =
      courseListState.sectionTarget &&
      descriptionEl?.querySelector('.planner-card[aria-current="true"]');
    if (card) card.scrollIntoView({ block: 'center' });
    else descriptionEl?.scrollTo({ top: 0 });
  });

  const catalog = untrack(() => createCatalogResults(services.filterService));
</script>

<svelte:window onkeydown={handleKeydown} />
<svelte:body
  use:fileDropTarget={takesFiles
    ? {
        onActiveChange: active => (fileDropActive = active),
        onFile: importFile,
      }
    : undefined}
/>

{#if fileDropActive}
  <div class="file-drop-overlay" transition:fade={{ duration: dur(150) }}>
    <span>Drop to import</span>
    <small>Workday progress (.xlsx) or a calendar (.ics)</small>
  </div>
{/if}

<a class="skip-link" href="#main" onclick={skipToMain}>Skip to main content</a>

<ErrorBanner />

<header class="app-header">
  <div class="header-content">
    <div class="header-left">
      <h1><span>WPI</span> Course Planner</h1>
      <div class="header-subtitle">
        <div class="timestamps-container">
          <span id="client-timestamp">{timestampState.clientLabel}</span>
          <span id="server-timestamp">{timestampState.serverLabel}</span>
        </div>
      </div>
    </div>
    <!-- The page's left panel, where it is a drawer. -->
    <div class="header-drawer-toggle">
      {#if currentPage === 'planner'}
        <DrawerToggle drawer="departments" label="Departments" side="left" />
      {:else if currentPage === 'schedule'}
        <DrawerToggle
          drawer="schedule"
          label="Courses"
          side="left"
          icon="list"
          count={appState.selectedCourses.length}
        />
      {/if}
    </div>
    <nav class="header-navigation" aria-label="Main navigation">
      <div class="nav-tabs-pill">
        <PageTabs onSwitch={switchToPageView} />
      </div>
    </nav>
    <div class="header-controls">
      <div class="undo-redo-controls">
        <UndoRedoButtons onUndo={handleUndo} onRedo={handleRedo} />
      </div>
      <button
        id="schedule-picker-btn"
        class="btn header-control"
        title="Select Schedule"
        onclick={openSchedulePicker}
      >
        {@html getInlineSVG('CALENDAR')}
        <span id="schedule-picker-label">{scheduleName}</span>
      </button>
      <div class="theme-selector">
        <ThemeSelector />
      </div>
      <SettingsMenu
        scheduleManagementService={services.scheduleManagementService}
        getTutorial={() => services.tutorial}
        onSchedules={openSchedulePicker}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />
    </div>
  </div>
</header>

<div
  class="app-body"
  id="planner-page"
  style:display={currentPage === 'planner' ? 'grid' : 'none'}
>
  <SidePanel
    class="sidebar"
    label="Department navigation"
    drawer={{ id: 'departments', title: 'Departments' }}
    config={PANEL_WIDTHS.sidebar}
    edge="right"
    resizeLabel="Resize department sidebar"
  >
    <div class="department-categories" id="department-list">
      <DepartmentSidebar filterService={services.filterService} />
    </div>
  </SidePanel>

  <main class="main-content" tabindex="-1">
    <div class="content-header">
      <div class="content-controls">
        <!-- Source order is Tab order, so it follows the screen: filters, search,
             details, left to right at every width. -->
        <div id="filter-buttons-host" class="content-controls-filter-host">
          <FilterButtons
            filterService={services.filterService}
            onFilter={openFilterModal}
          />
        </div>
        <div class="search-input-wrapper">
          <SearchBar filterService={services.filterService} {debouncedSearch} />
        </div>
        <DrawerToggle drawer="details" label="Details" side="right" />
      </div>
    </div>
    <div class="course-container" id="course-container">
      <DegreeFilterBanner filterService={services.filterService} />
      <DegreeProjectNote filterService={services.filterService} />
      <CourseList
        filtered={catalog.courses}
        filterService={services.filterService}
        courseSelectionService={services.courseSelectionService}
        profileStateManager={services.profileStateManager}
      />
    </div>
  </main>

  <SidePanel
    class={styles['right-panel']}
    data-right-panel
    label="Course details and selection"
    drawer={{ id: 'details', title: 'Details' }}
    config={PANEL_WIDTHS.rightPanel}
    edge="left"
    resizeLabel="Resize course details panel"
  >
    <section class={styles['selected-courses-section']}>
      <SelectedCoursesPanel
        courseSelectionService={services.courseSelectionService}
        onPickSections={() => switchToPageView('schedule')}
      />
    </section>
    <section class={styles['course-description-section']}>
      <div
        class={styles['course-description-content']}
        id="course-description"
        bind:this={descriptionEl}
      >
        {#if courseListState.selectedCourse}
          <CourseDescription course={courseListState.selectedCourse} />
        {:else}
          <CatalogOverview courses={catalog.courses} />
        {/if}
      </div>
    </section>
  </SidePanel>
</div>

<div
  class="app-body schedule-page"
  id="schedule-page"
  style:display={currentPage === 'schedule' ? 'flex' : 'none'}
>
  <div class="schedule-page-layout">
    <!-- The wizard mounts in this sidebar, so dismissing the drawer while it
         is in use cancels it rather than leaving it open out of sight. -->
    <SidePanel
      class="schedule-sidebar"
      label="Schedule courses"
      drawer={{ id: 'schedule', title: 'Courses' }}
      onDrawerClose={() => {
        if (wizardState.isOpen) componentWizardService.closeComponentWizard();
      }}
      config={PANEL_WIDTHS.scheduleSidebar}
      edge="right"
      resizeLabel="Resize schedule sidebar"
    >
      <div class="schedule-sidebar-header">
        <div
          id="calendar-events-header-slot"
          class="calendar-events-header-slot"
        >
          <CalendarEventsButton
            onClick={() => localEventService.openManager()}
          />
        </div>
      </div>
      <div
        class="schedule-sidebar-content"
        id="schedule-sidebar-content"
        class:wizard-active={wizardState.isOpen}
        use:wizardScrollLock={wizardState.isOpen}
      >
        <ScheduleSidebar
          onBrowse={() => switchToPageView('planner')}
          courseSelectionService={services.courseSelectionService}
          getIncompleteInfo={(sc: SelectedCourse) =>
            componentWizardService.getIncompleteSelectionInfo(sc)}
          onOpenWizard={(course: Course) =>
            componentWizardService.openComponentWizard(course)}
        />
        <WizardHost />
      </div>
      <div class="schedule-sidebar-content-footer">
        <AutoScheduleControls
          autoScheduleOrchestrator={services.autoScheduleOrchestrator}
          onOpenAutoSchedule={() => autoScheduleService.openAutoSchedule()}
        />
      </div>
    </SidePanel>

    <main class="schedule-main" tabindex="-1">
      <ScheduleGrids
        colorService={services.colorService}
        onOpenSectionInfo={(courseId: string, sectionNumber: string) =>
          sectionInfoService.show(courseId, sectionNumber)}
        onOpenEvent={(eventId: string) =>
          localEventService.openEditModal(eventId)}
      />
    </main>
  </div>
</div>

<main
  class="app-body degree-page"
  id="degree-page"
  tabindex="-1"
  style:display={currentPage === 'degree' ? 'flex' : 'none'}
>
  <DegreePage degreeImportService={services.degreeImportService} />
</main>
