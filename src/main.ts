import './style.css';
import { mount } from 'svelte';
import App from './svelte/App.svelte';
import ModalLayer from './svelte/modals/ModalLayer.svelte';
import { DeviceDetection } from './utils/deviceDetection';
import { AppBootstrap } from './bootstrap/AppBootstrap';
import { setupTutorial } from './services/tutorial/setupTutorial';
import { appState } from './core/state/appState.svelte';
import { courseListState } from './svelte/courseListState.svelte';
import type { RankingPreferences } from './services/scheduling/rankingPreferences';
import type { ServiceContainer } from './bootstrap/ServiceContainer';

DeviceDetection.initialize();

const services = AppBootstrap.createServices();

// Non-UI bootstrap (sync): inject the standalone scheduling services and
// register the default filters before the component shell mounts. The
// course-data sync is an App.svelte $effect on appState.loadedDepartments,
// established at mount - before the async data load in startApp() fires it.
AppBootstrap.initStandaloneServices(services);
AppBootstrap.initializeFilters(services);

// Mount the declarative root shell (App.svelte) into #app. The modal layer is
// mounted separately into #modal-root (outside #app) to keep modal
// stacking/z-index independent of the app layout's containing block. getTutorial is a thunk:
// services.tutorial is assigned below, after this mount.
const appEl = document.getElementById('app');
if (appEl) {
  mount(App, { target: appEl, props: { services } });
}

const modalRootEl = document.getElementById('modal-root');
if (modalRootEl) {
  mount(ModalLayer, {
    target: modalRootEl,
    props: {
      getTutorial: () => services.tutorial,
      scheduleManagementService: services.scheduleManagementService,
      filterService: services.filterService,
      courseSelectionService: services.courseSelectionService,
      autoScheduleOrchestrator: services.autoScheduleOrchestrator,
      degreeImportService: services.degreeImportService,
      getDepartments: () => appState.loadedDepartments,
    },
  });
}

services.tutorial = setupTutorial(services);

// Expose the service container globally for development/testing.
declare global {
  interface Window {
    services: ServiceContainer;
    /** Settles when startup is over, so tests need not guess from the data. */
    appReady: Promise<void>;
    /** What the screen is showing that no service owns, read-only. */
    appView: {
      readonly ranking: RankingPreferences;
      readonly viewedCourseId: string | null;
    };
  }
}
window.services = services;
window.appView = {
  get ranking() {
    return appState.rankingPreferences;
  },
  get viewedCourseId() {
    return courseListState.selectedCourseId;
  },
};

// Async startup (data load, theme, auto-scheduler wiring, welcome tutorial).
// Runs after the shell is mounted + the tutorial is wired, so the welcome
// auto-start sees services.tutorial set. Errors are handled inside, so the
// promise always resolves.
window.appReady = AppBootstrap.startApp(services);
