<script lang="ts">
  import { uiState, closeModal } from '../../services/ui/uiState.svelte';
  import { closeConfirm, modalState } from './modalState.svelte';
  import Tutorials from './Tutorials.svelte';
  import SectionInfo from './SectionInfo.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import CalendarEvents from './CalendarEvents.svelte';
  import LocalEvent from './LocalEvent.svelte';
  import IcsImport from './IcsImport.svelte';
  import AutoScheduleIntro from './AutoScheduleIntro.svelte';
  import SchedulePicker from './SchedulePicker.svelte';
  import FilterModal from './FilterModal.svelte';
  import DegreeImportWarning from './DegreeImportWarning.svelte';
  import TimeGridModal from './TimeGridModal.svelte';
  import type { TutorialSetup } from '../../services/tutorial/setupTutorial';
  import type { ScheduleManagementService } from '../../services/selection/ScheduleManagementService';
  import type { FilterService } from '../../services/filtering/FilterService';
  import type { CourseSelectionService } from '../../services/selection/CourseSelectionService';
  import type { AutoScheduleOrchestrator } from '../../services/scheduling/AutoScheduleOrchestrator';
  import type { DegreeImportService } from '../../services/degree/degreeImportService';
  import type { Department } from '../../types/types';

  let {
    getTutorial,
    scheduleManagementService,
    filterService,
    courseSelectionService,
    autoScheduleOrchestrator,
    degreeImportService,
    getDepartments,
  }: {
    // Thunk, not a value: services.tutorial is assigned after this layer
    // mounts, so it must be read lazily at render time. The {#each} re-runs on
    // every uiState.openModals change, so reading it when 'tutorials' opens
    // returns the (by-then-set) instance.
    getTutorial: () => TutorialSetup | undefined;
    scheduleManagementService: ScheduleManagementService;
    filterService: FilterService;
    courseSelectionService: CourseSelectionService;
    autoScheduleOrchestrator: AutoScheduleOrchestrator;
    degreeImportService: DegreeImportService;
    getDepartments: () => Department[];
  } = $props();

  // The app's only modal renderer: one component per type-id in
  // uiState.openModals, the modal source of truth.
  //
  // Closing goes through closeModal(id), which keeps tutorial snapshots
  // correct; removing the id plays the hide transition, then unmounts the
  // component. Modals with a payload read it from modalState, set by the
  // trigger site before openModal.
</script>

{#each uiState.openModals as id (id)}
  {#if id === 'tutorials'}
    {@const tutorial = getTutorial()}
    {#if tutorial}
      <Tutorials {tutorial} onRequestClose={() => closeModal('tutorials')} />
    {/if}
  {:else if id === 'section-info'}
    <SectionInfo onRequestClose={() => closeModal('section-info')} />
  {:else if id === 'confirm'}
    <!-- Each message is a dialog of its own, focus and field included. -->
    {@const payload = modalState.confirms[0]}
    {#key payload}
      {#if payload}
        <ConfirmDialog {payload} onRequestClose={() => closeConfirm(payload)} />
      {/if}
    {/key}
  {:else if id === 'calendar-events'}
    <CalendarEvents onRequestClose={() => closeModal('calendar-events')} />
  {:else if id === 'local-event'}
    <LocalEvent onRequestClose={() => closeModal('local-event')} />
  {:else if id === 'ics-import'}
    <IcsImport onRequestClose={() => closeModal('ics-import')} />
  {:else if id === 'auto-schedule-intro'}
    <AutoScheduleIntro
      onRequestClose={() => closeModal('auto-schedule-intro')}
    />
  {:else if id === 'schedule-picker'}
    <SchedulePicker
      {scheduleManagementService}
      {degreeImportService}
      onRequestClose={() => closeModal('schedule-picker')}
    />
  {:else if id === 'degree-import-warning'}
    <DegreeImportWarning
      onRequestClose={() => closeModal('degree-import-warning')}
    />
  {:else if id === 'filter-modal'}
    <FilterModal
      typeId="filter-modal"
      {filterService}
      {courseSelectionService}
      {autoScheduleOrchestrator}
      {getDepartments}
      onRequestClose={() => closeModal('filter-modal')}
    />
  {:else if id === 'time-grid'}
    <TimeGridModal
      {filterService}
      onRequestClose={() => closeModal('time-grid')}
    />
  {:else if id === 'auto-schedule-filter'}
    <FilterModal
      typeId="auto-schedule-filter"
      {filterService}
      {courseSelectionService}
      {autoScheduleOrchestrator}
      {getDepartments}
      onRequestClose={() => closeModal('auto-schedule-filter')}
    />
  {/if}
{/each}
