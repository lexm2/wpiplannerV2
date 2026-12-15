import { CourseDataService } from '../services/data/courseDataService';
import { CourseSelectionService } from '../services/selection/CourseSelectionService';
import { BitMaskEngine } from '../core/scheduling/BitMaskEngine';
import { FilterService } from '../services/filtering/FilterService';
import { ScheduleManagementService } from '../services/selection/ScheduleManagementService';
import { YearScheduleSwitcher } from '../services/selection/YearScheduleSwitcher';
import { ProfileStateManager } from '../core/state/ProfileStateManager';
import { ThemeManager } from '../themes/ThemeManager';
import { OperationManager } from '../utils/RequestCancellation';
import { showAppError } from '../services/ui/uiState.svelte';
import { loadServerTimestamp } from '../svelte/timestampState.svelte';
import { rateMyProfessorService } from '../services/external/RateMyProfessorService';
import { StorageWorkerManager } from '../workers/StorageWorkerManager';
import { TermBoundsService } from '../utils/termBounds';
import { createFilters } from '../core/filtering/filters';
import { BookmarkFilter } from '../core/filtering/filters/BookmarkFilter';
import { CourseColorService } from '../services/scheduling/CourseColorService';
import { AutoScheduleOrchestrator } from '../services/scheduling/AutoScheduleOrchestrator';
import { DegreeImportService } from '../services/degree/degreeImportService';
import { TransactionalStorageManager } from '../core/storage/TransactionalStorageManager';
import { appState } from '../core/state/appState.svelte';
import { setActiveScheduleSource } from '../core/filtering/filters/ConflictFilter';
import { calendarEventProvider } from '../services/scheduling/calendarEventProvider';
import { componentWizardService } from '../services/scheduling/componentWizardService';
import { localEventService } from '../services/scheduling/localEventService';
import { sectionInfoService } from '../services/scheduling/sectionInfoService';
import { autoScheduleService } from '../services/scheduling/autoScheduleService';
import { degreeBucketService } from '../services/degree/degreeBucketService';
import { degreePlanService } from '../services/degree/degreePlanService';
import type { ServiceContainer } from './ServiceContainer';
import { logger } from '../utils/logger';
import { STORAGE_KEYS } from '../utils/storageKeys';

/** The course catalog could not be fetched or understood: not a storage problem. */
class CatalogLoadError extends Error {}

export class AppBootstrap {
  static createServices(): ServiceContainer {
    const profileStateManager = ProfileStateManager.getInstance();

    // ThemeManager already applied the saved theme synchronously before
    // first paint; this only swaps in the writer for later setTheme() calls.
    // It must not re-read: storage has not loaded yet.
    const themeManager = ThemeManager.getInstance();
    themeManager.setStorage({
      saveThemePreference: (themeId: string) =>
        profileStateManager.updatePreferences(
          { theme: themeId },
          'theme-manager',
        ),
    });

    // The catalog is by far the largest download, so it starts here, before
    // the shell mounts, and is only applied later in initializeAsyncServices.
    const courseDataService = new CourseDataService();
    courseDataService.prefetchCourseData();
    const courseSelectionService = new CourseSelectionService(
      profileStateManager,
    );
    const conflictDetector = new BitMaskEngine();

    const filterService = new FilterService();

    const scheduleManagementService = new ScheduleManagementService(
      profileStateManager,
      courseSelectionService,
    );
    const yearScheduleSwitcher = new YearScheduleSwitcher(
      profileStateManager,
      scheduleManagementService,
      courseSelectionService,
    );
    courseSelectionService.setYearSwitcher(yearScheduleSwitcher);

    const operationManager = new OperationManager();

    // Derived UI services: depend only on courseSelectionService/filterService.
    const colorService = new CourseColorService(courseSelectionService);
    const autoScheduleOrchestrator = new AutoScheduleOrchestrator(
      courseSelectionService,
      filterService,
    );

    // Degree page: imports/persists the Workday Academic Progress export.
    // Uses its own storage-manager handle (degree data lives in localStorage,
    // independent of the schedule/IndexedDB collection).
    const degreeStorage = new TransactionalStorageManager();
    const degreeImportService = new DegreeImportService(degreeStorage);
    degreeBucketService.init(degreeStorage, profileStateManager);

    return {
      profileStateManager,
      courseDataService,
      courseSelectionService,
      conflictDetector,
      filterService,
      scheduleManagementService,
      yearScheduleSwitcher,
      themeManager,
      operationManager,
      colorService,
      autoScheduleOrchestrator,
      degreeImportService,
    };
  }

  // Inject the non-singleton services into the standalone scheduling-service
  // singletons. Runs before the tutorial and component mount.
  static initStandaloneServices(services: ServiceContainer): void {
    const {
      courseSelectionService,
      courseDataService,
      filterService,
      profileStateManager,
      colorService,
      autoScheduleOrchestrator,
      yearScheduleSwitcher,
    } = services;

    componentWizardService.init(
      courseSelectionService,
      courseDataService,
      filterService,
      yearScheduleSwitcher,
    );
    localEventService.init(profileStateManager);
    sectionInfoService.init(courseSelectionService, colorService);
    autoScheduleService.init(
      courseSelectionService,
      filterService,
      colorService,
      autoScheduleOrchestrator,
    );
    degreePlanService.init(profileStateManager, filterService);
  }

  static initializeFilters(services: ServiceContainer): void {
    const { filterService, courseDataService } = services;

    const deps = {
      rmp: rateMyProfessorService,
      searchIndex: () => courseDataService.getSearchIndex(),
    };
    for (const filter of createFilters(deps)) {
      filterService.registerFilter(filter);
    }
    filterService.registerFilter(
      new BookmarkFilter(() =>
        services.profileStateManager.getBookmarkedCourseIds(),
      ),
    );
  }

  static async initializeAsyncServices(
    services: ServiceContainer,
  ): Promise<void> {
    const {
      profileStateManager,
      courseSelectionService,
      scheduleManagementService,
    } = services;

    // The small static fetches depend on nothing, so they run while storage
    // loads. None of them rejects (each logs and falls back), and RMP is
    // caught here too so a bad ratings file can never hold up course data.
    const rmpLoad = rateMyProfessorService
      .loadData()
      .catch(error => logger.warn('Rate My Professor data failed:', error));
    const termBoundsLoad = TermBoundsService.getInstance().loadTermBounds();
    const timestampLoad = loadServerTimestamp();

    const storageWorker = StorageWorkerManager.getInstance();
    await storageWorker.initialize();

    await profileStateManager.loadFromStorage();
    await courseSelectionService.initialize();
    await scheduleManagementService.initialize();

    // Course data last: setting it fires the first-load effect in
    // appEffects, which reads the loaded profile and the term bounds (the
    // default academic year). Ratings keep their old place ahead of it too.
    // The fetch itself has been running since createServices; this only
    // waits for it and publishes the result (or throws its failure).
    await Promise.all([rmpLoad, termBoundsLoad]);
    await AppBootstrap.loadCatalog(services);
    await timestampLoad;
    await AppBootstrap.loadDegree(services);
  }

  /** Only the fetch is blamed on the network; see CatalogLoadError. */
  private static async loadCatalog(services: ServiceContainer): Promise<void> {
    try {
      await services.courseDataService.loadCourseData();
    } catch (error) {
      throw new CatalogLoadError('Failed to load the course catalog', {
        cause: error,
      });
    }
  }

  // Both rehydrate from saved data and need the catalog, so a catalog failure
  // skips them until a retry.
  private static async loadDegree(services: ServiceContainer): Promise<void> {
    // Rehydrate a previously-imported degree record (no-op if none/invalid).
    await services.degreeImportService.load();
    // ...and the manual bucket layout / course placements layered over it.
    degreeBucketService.load();
    // The undo baseline is taken before the placements load; take it again so
    // Undo never steps back to a state with none.
    services.profileStateManager.seedUndoBaseline();
  }

  static setupWindowUnloadHandler(): void {
    // Not async: a returned Promise is truthy, which is the legacy signal for
    // forcing the browser's unload dialog.
    window.addEventListener('beforeunload', e => {
      const profileStateManager = ProfileStateManager.getInstance();

      if (profileStateManager.hasPendingSaves()) {
        // preventDefault() triggers the browser's unload confirmation.
        e.preventDefault();
        return;
      }

      StorageWorkerManager.getInstance().terminate();
    });
  }

  // Async app startup, run after the component shell is mounted. Wires the
  // auto-scheduler's calendar provider and registers the unload handler first,
  // so a failed load cannot skip them; then loads data + storage, applies the
  // saved theme, and auto-starts the welcome tutorial on first visit. Views
  // show loading states until appState.loadedDepartments populates
  // (App.svelte's $effect drives the sync).
  static async startApp(services: ServiceContainer): Promise<void> {
    services.autoScheduleOrchestrator.setCalendarEventProvider(
      calendarEventProvider,
    );
    // Conflict filtering reads the calendar events and the selection live, so
    // neither is copied into the criteria.
    setActiveScheduleSource({
      calendarSlots: () => calendarEventProvider.getAllLocalEventBlockedTimes(),
      selectedCourses: () => appState.selectedCourses,
    });
    AppBootstrap.setupWindowUnloadHandler();

    try {
      await AppBootstrap.initializeAsyncServices(services);

      // Apply the saved theme now that storage has loaded.
      const savedTheme =
        services.profileStateManager.getPreferences()?.theme ?? 'wpi-dark';
      services.themeManager.setTheme(savedTheme, { persist: false });

      await AppBootstrap.startFirstVisitTutorial(services);
    } catch (error) {
      logger.error('Failed to initialize application:', error);
      if (error instanceof CatalogLoadError) {
        showAppError(
          "Couldn't load the course catalog. Check your connection and try again. Your saved schedules are untouched.",
          { onRetry: () => AppBootstrap.retryCatalog(services) },
        );
        return;
      }
      // Storage is loaded first in initializeAsyncServices, so by the time a
      // later step throws the in-memory state is populated and the export the
      // banner offers is a real backup rather than an empty shell.
      showAppError(
        'Failed to initialize application. Some features may not work properly.',
        {
          onClearData: () =>
            services.scheduleManagementService.clearAllSchedules(),
          onExportData: () =>
            services.scheduleManagementService.exportAllSchedules(),
        },
      );
    }
  }

  // The rest of startup that the failed catalog fetch skipped.
  private static async retryCatalog(services: ServiceContainer): Promise<void> {
    await AppBootstrap.loadCatalog(services);
    await loadServerTimestamp();
    await AppBootstrap.loadDegree(services);
    await AppBootstrap.startFirstVisitTutorial(services);
  }

  // A tutorial that can't start costs the student nothing and the next visit
  // tries again, so it must not surface as the app failing to start.
  private static async startFirstVisitTutorial(
    services: ServiceContainer,
  ): Promise<void> {
    if (localStorage.getItem(STORAGE_KEYS.VISITED)) return;
    try {
      await services.tutorial?.start('welcome');
    } catch (error) {
      logger.warn('Could not start the welcome tutorial:', error);
    }
  }
}
