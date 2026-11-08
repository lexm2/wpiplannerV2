import { untrack } from 'svelte';
import type { PageId } from '../types/uiState';
import type { ConflictCriteria } from '../types/filters';
import type { ServiceContainer } from '../bootstrap/ServiceContainer';
import { uiState, closeModal } from '../services/ui/uiState.svelte';
import { appState } from '../core/state/appState.svelte';
import { degreeState } from './degree/degreeState.svelte';
import { degreePlanService } from '../services/degree/degreePlanService';
import { headerCollapsed, tutorialsAvailable } from './phoneLayout.svelte';
import { tutorialOverlayState } from './tutorial/tutorialOverlayState.svelte';
import { updateClientTimestamp } from './timestampState.svelte';
import { wizardState } from './wizardState.svelte';
import {
  drawerMode,
  isDrawerOpen,
  openDrawer,
  closeDrawer,
} from './drawerState.svelte';

/**
 * Installs the app's global side-effect bridges. Call once during App.svelte
 * initialization (so the `$effect`s register in its component scope).
 *
 * Each effect tracks exactly one rune, then runs its body `untrack`ed so the
 * services it writes can't re-trigger it, and skips its initial (mount) fire.
 * Keeping these out of the layout root leaves App.svelte as pure composition.
 */
export function installAppEffects(services: ServiceContainer): void {
  // Active-schedule (re)activation -> sync the academicYear filter to the newly
  // activated schedule's year. The first run is skipped (the initial year filter
  // is set by the loadedDepartments effect on data load), exclusion-only changes
  // are ignored, and the body runs untracked so its filter writes don't re-fire.
  let activationInit = false;
  $effect(() => {
    appState.activation; // track activation events only
    untrack(() => {
      if (!activationInit) {
        activationInit = true;
        return;
      }
      if (appState.activation.source === 'calendar-event') return;

      const activeSchedule =
        services.scheduleManagementService.getActiveSchedule();
      if (activeSchedule) {
        if (activeSchedule.year !== undefined) {
          services.filterService.addFilter('academicYear', {
            year: activeSchedule.year,
          });
        } else {
          const defaultYear =
            services.profileStateManager.getDefaultAcademicYear();
          if (defaultYear !== undefined) {
            services.filterService.addFilter('academicYear', {
              year: defaultYear,
            });
          }
        }
      }
    });
  });

  // Page navigation -> reset search + department filters on entering the schedule
  // page (the initial run is a no-op since the start page is 'planner'). Both
  // SearchBar and DepartmentSidebar react to these removals on their own.
  let prevPage: PageId = uiState.currentPage;
  $effect(() => {
    const page = uiState.currentPage;
    untrack(() => {
      if (page === 'schedule' && prevPage !== 'schedule') {
        services.filterService.removeFilter('searchText');
        services.filterService.removeFilter('department');
      }
      // A drawer belongs to the page it was opened on, which is now hidden.
      if (page !== prevPage) closeDrawer();
      prevPage = page;
    });
  });

  // Wizard -> schedule drawer. The wizard mounts inside the schedule sidebar,
  // so where that sidebar is a drawer, opening the wizard slides it in (also on
  // narrowing the window mid-wizard), and the wizard closing slides it back out
  // - but only if the wizard was what opened it. Dismissing the drawer cancels
  // the wizard (App.svelte's onDrawerClose), so the two never part.
  let drawerForWizard = false;
  $effect(() => {
    const wizardOpen = wizardState.isOpen;
    const asDrawer = drawerMode.schedule.current;
    untrack(() => {
      if (wizardOpen && asDrawer && !isDrawerOpen('schedule')) {
        drawerForWizard = openDrawer('schedule');
      } else if (!wizardOpen && drawerForWizard) {
        drawerForWizard = false;
        closeDrawer('schedule');
      }
    });
  });

  // Window narrows to a phone -> no tutorials there. A running one ends the
  // way "Skip tutorial" does (exit: restores the user's schedules and leaves
  // the tutorial system without chaining into the next one), and the
  // Tutorials list closes, since its buttons could no longer start anything.
  $effect(() => {
    const available = tutorialsAvailable();
    untrack(() => {
      if (available) return;
      if (tutorialOverlayState.step) services.tutorial?.service.exit();
      closeModal('tutorials');
    });
  });

  // Window crosses a breakpoint that moves what a tutorial step points at (the
  // gear menu taking over the header's buttons, a side panel becoming a drawer)
  // -> re-apply the running step for the new layout.
  let layoutInit = false;
  $effect(() => {
    headerCollapsed.current; // track
    drawerMode.schedule.current; // track
    drawerMode.departments.current; // track
    drawerMode.details.current; // track
    untrack(() => {
      if (!layoutInit) {
        layoutInit = true;
        return;
      }
      services.tutorial?.service.relocate(true);
    });
  });

  // Selection change -> release colors for deselected courses + invalidate any
  // generated auto-schedules + refresh the sections "avoid conflicts" blocks
  // against (it stores them, and would otherwise keep the selection from when
  // it was switched on). The initial run (mount, empty selection) is skipped.
  let selectionInit = false;
  $effect(() => {
    appState.selectedById; // track selection identity changes
    untrack(() => {
      if (!selectionInit) {
        selectionInit = true;
        return;
      }
      services.colorService.releaseUnselectedColors();
      services.autoScheduleOrchestrator.invalidateOnSelectionChange();

      const conflict =
        services.filterService.getCriteria<ConflictCriteria>('periodConflict');
      if (conflict?.avoidConflicts) {
        services.filterService.addFilter('periodConflict', {
          ...conflict,
          selectedCourses: services.courseSelectionService.getSelectedCourses(),
        });
      }
    });
  });

  // Course-data load/refresh -> sync the non-reactive services off
  // appState.loadedDepartments. CourseDataService reassigns loadedDepartments
  // (a $state.raw freshly-built array) on the initial fetch and every post-sync
  // refresh; one effect covers both. The mount run sees the empty array and is
  // skipped (dataSubsInit) - startApp triggers loadCourseData after mount, so the
  // first real fire is the initial load; initialLoadDone then routes one-time
  // setup vs. the lighter refresh path.
  let dataSubsInit = false;
  let initialLoadDone = false;
  $effect(() => {
    appState.loadedDepartments; // track data load/refresh
    untrack(() => {
      if (!dataSubsInit) {
        dataSubsInit = true;
        return;
      }
      const departments = appState.loadedDepartments;
      services.profileStateManager.setCourseData(departments);

      if (!initialLoadDone) {
        initialLoadDone = true;
        updateClientTimestamp();

        // Backfill year for existing schedules that lack one.
        const defaultYear =
          services.profileStateManager.getDefaultAcademicYear();
        for (const schedule of services.profileStateManager.getAllSchedules()) {
          if (schedule.year === undefined && defaultYear !== undefined) {
            services.profileStateManager.updateSchedule(
              schedule.id,
              { year: defaultYear },
              'system',
            );
          }
        }
        // After the backfill, so that housekeeping is part of the baseline
        // rather than an undo step: Undo starts disabled on a fresh load.
        services.profileStateManager.seedUndoBaseline();

        // Apply academic year filter based on the active schedule's year.
        if (!services.filterService.hasFilter('academicYear')) {
          const activeSchedule =
            services.profileStateManager.getActiveSchedule();
          const yearToFilter = activeSchedule?.year ?? defaultYear;
          if (yearToFilter !== undefined) {
            services.filterService.addFilter('academicYear', {
              year: yearToFilter,
            });
          }
        }
      }
    });
  });

  // Active-schedule change -> let the tutorial auto-cancel if the user navigated
  // away from its schedule. services.tutorial is assigned in main.ts after mount,
  // so it may be undefined on the initial run (guarded by ?.).
  $effect(() => {
    appState.activeScheduleId; // track active-schedule changes
    untrack(() => {
      services.tutorial?.onActiveScheduleChange();
    });
  });

  // Degree record, sheet or active schedule changed -> rebuild the degree
  // filter. Its exclusion list (courses on the record or in the schedule) was
  // computed when the user clicked Browse, so a different schedule or a
  // re-imported record leaves it hiding the wrong courses; a cleared record or
  // another sheet removes it outright (refreshBrowse does both, and waits out
  // a sheet that is still downloading). Course selection changes are deliberately NOT
  // tracked: a course the user just added from the filtered list should not
  // vanish from under them. The initial run is skipped (nothing is filtered yet).
  let degreeFilterInit = false;
  $effect(() => {
    degreeState.record; // track the record
    degreeState.view; // track the sheet, and its download finishing
    appState.activeScheduleId; // track the active schedule
    untrack(() => {
      if (!degreeFilterInit) {
        degreeFilterInit = true;
        return;
      }
      degreePlanService.refreshBrowse();
    });
  });
}
