<script lang="ts">
  // Dynamic steps, breadcrumb jumps, directional slide-in with staggered cards,
  // term grouping, async/RMP/seat badges, toggle-select, Skip/Next/Finish footer,
  // filter status + hidden/year notices, live + hover grid preview, escape-to-cancel
  // - all derived from wizardState.{currentStep,selections} + the active filters.
  import { onMount } from 'svelte';
  import CloseButton from './ui/CloseButton.svelte';
  import { fade } from 'svelte/transition';
  import { slideX, dur } from './transitions';
  import { appState } from '../core/state/appState.svelte';
  import { wizardState } from './wizardState.svelte';
  import { modalState, showConfirm } from './modals/modalState.svelte';
  import { openModal, uiState } from '../services/ui/uiState.svelte';
  import { clearSectionFilters } from '../services/filtering/sectionFilters';
  import {
    determineAvailableSteps,
    getOptionsWithFilterInfo,
    groupSectionsByTerm,
    getTermName,
    isAsyncPeriod,
    getSeatsInfo,
    getRmpRatingClass,
    describeActiveFilters,
    getScheduleYearMismatch,
    sectionMeetings,
  } from './wizardLogic';
  import { instructorsOf } from '../core/filtering/filters/RMPRatingFilter';
  import { componentWizardService } from '../services/scheduling/componentWizardService';
  import { rateMyProfessorService } from '../services/external/RateMyProfessorService';
  import { getInlineSVG } from '../utils/iconPaths';
  import type { ComponentKind, Section, SectionsByKind } from '../types/types';

  import styles from '../styles/components/component-wizard.module.css';

  // Snapshot the config for this open - the host {#if} mounts a fresh instance per
  // launch, so this is stable for the component's lifetime and survives the close
  // fade-out (when the store nulls config).
  const cfg = wizardState.config!;
  const { course, filterService } = cfg;

  const STEP_LABELS: Record<ComponentKind, string> = {
    lecture: 'Lecture',
    discussion: 'Discussion',
    lab: 'Lab',
  };
  const STEP_TITLES: Record<ComponentKind, string> = {
    lecture: 'Select Lecture',
    discussion: 'Select Discussion',
    lab: 'Select Lab',
  };

  const currentStep = $derived(wizardState.currentStep);
  const selections = $derived(wizardState.selections);

  // Recomputes when the chosen lecture changes (drives breadcrumbs + navigation).
  const availableSteps = $derived(
    determineAvailableSteps(course, selections.lecture ?? null),
  );

  // Reads filterService.getActiveFilters() transitively, so it re-runs live when
  // filters change.
  const optionInfo = $derived(
    getOptionsWithFilterInfo(course, filterService, currentStep, selections),
  );
  const hiddenCount = $derived(
    optionInfo.totalBeforeFilter - optionInfo.filtered.length,
  );

  // Term groups with a running card index for the stagger animation.
  const termGroups = $derived.by(() => {
    let offset = 0;
    return groupSectionsByTerm(optionInfo.filtered).map(g => {
      const startIndex = offset;
      offset += g.sections.length;
      return { ...g, startIndex };
    });
  });

  const filterDescriptions = $derived(describeActiveFilters(filterService));
  // A single section has nothing to narrow, unless a filter is what's hiding it.
  const canFilter = $derived(
    optionInfo.totalBeforeFilter > 1 || filterDescriptions.length > 0,
  );
  // Judged against the schedule the picks would land on, not the filter: the
  // filter can show any year, but the grid only holds the schedule's own.
  const scheduleYearMismatch = $derived(
    getScheduleYearMismatch(course, appState.activeSchedule?.year),
  );

  // The course can leave the schedule while the wizard is open (its Remove
  // button, a schedule switch); Finish could then only fail.
  const courseStillSelected = $derived(
    appState.selectedCourses.some(sc => sc.course.id === course.id),
  );
  $effect(() => {
    if (!courseStillSelected) cancel();
  });

  const headingId = $props.id();
  let rootEl: HTMLElement | undefined = $state();
  let headingEl: HTMLElement | undefined = $state();
  // Read at script init, before onMount moves focus into the wizard.
  const opener = document.activeElement;

  // On teardown (after the fade-out; effects are frozen once the outro starts)
  // focus goes back to whatever opened the wizard, unless the user has already
  // moved it elsewhere on purpose - which includes a newer wizard for another
  // course.
  onMount(() => {
    headingEl?.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      const focusIsLost =
        !active || active === document.body || rootEl?.contains(active);
      if (focusIsLost && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  });

  const currentIndex = $derived(availableSteps.indexOf(currentStep));
  const isFirstStep = $derived(currentIndex === 0);
  const isLastStep = $derived(currentIndex === availableSteps.length - 1);
  const hasSelection = $derived(selections[currentStep] !== undefined);
  // Steps (and their staggered cards) slide in from the side matching the
  // navigation direction.
  const dirSign = $derived(wizardState.direction === 'forward' ? 1 : -1);

  function selectSection(section: Section): void {
    const step = currentStep;
    const isSame = selections[step]?.crn === section.crn;

    if (step === 'lecture') {
      // Picking/clearing a lecture always resets dependent discussion/lab.
      wizardState.selections = isSame ? {} : { lecture: section };
    } else if (isSame) {
      const { [step]: _cleared, ...rest } = selections;
      wizardState.selections = rest;
    } else {
      wizardState.selections = { ...selections, [step]: section };
    }

    componentWizardService.previewSelections(course, wizardState.selections);
  }

  // The footer swaps Next for Skip/Finish in the same spot, so the second click
  // of a double-click would land on the replacement and skip a step.
  function singleClick(e: MouseEvent, action: () => void): void {
    if (e.detail > 1) return;
    action();
  }

  function next(): void {
    if (currentIndex < availableSteps.length - 1) {
      wizardState.jumpToStep(availableSteps[currentIndex + 1]);
    }
  }

  function prev(): void {
    if (currentIndex > 0) {
      wizardState.jumpToStep(availableSteps[currentIndex - 1]);
    }
  }

  function tryComplete(): void {
    // Truthiness, not `=== null`: an unfilled kind is an ABSENT key.
    const missing = availableSteps
      .filter(step => !selections[step])
      .map(step =>
        step === 'lecture'
          ? 'a lecture'
          : step === 'discussion'
            ? 'a discussion section'
            : 'a lab section',
      );
    if (missing.length > 0) {
      showConfirm({
        title: 'Incomplete course',
        message: `You still need to select ${missing.join(' and ')}. Finish anyway?`,
        confirmLabel: 'Finish anyway',
        onConfirm: () =>
          void componentWizardService.completeWizard(
            course,
            wizardState.selections,
          ),
      });
      return;
    }
    void componentWizardService.completeWizard(course, wizardState.selections);
  }

  function cancel(): void {
    componentWizardService.closeComponentWizard();
  }

  function clearFilters(): void {
    if (filterService) clearSectionFilters(filterService);
  }

  function openSectionFilters(): void {
    modalState.filter = {
      mode: 'sections',
      sectionsShown: () => ({
        shown: optionInfo.filtered.length,
        total: optionInfo.totalBeforeFilter,
      }),
    };
    openModal('filter-modal');
  }

  function hoverPreview(section: Section): void {
    componentWizardService.previewHover(course, {
      [currentStep]: section,
    } satisfies SectionsByKind);
  }

  function clearHoverPreview(): void {
    componentWizardService.previewSelections(course, wizardState.selections);
  }

  function onKeydown(e: KeyboardEvent): void {
    // A modal opened over the wizard (filters, section info) takes Escape for
    // itself. Which window listener runs first depends on mount order, so check
    // both that none is open and that none has just closed on this key.
    if (
      e.key === 'Escape' &&
      !e.defaultPrevented &&
      uiState.openModals.length === 0
    ) {
      e.preventDefault();
      cancel();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<!-- `|global` because WizardHost's {#if} unmounts us from an ancestor block, so a
     local outro would never play - the panel would just vanish. -->
<div
  class={['sidebar-panel', styles['sidebar-panel--component-wizard']]}
  role="region"
  aria-labelledby={headingId}
  bind:this={rootEl}
  transition:fade|global={{ duration: dur(250) }}
>
  <div class={styles['wizard-header']}>
    {#if canFilter}
      <button
        id="wizard-filter-btn"
        class={[
          'filter-btn',
          styles['wizard-filter-btn'],
          { active: filterDescriptions.length > 0 },
        ]}
        onclick={openSectionFilters}
      >
        {@html getInlineSVG('FILTER_FILLED', 'filter-icon')}
        Filter sections
      </button>
    {/if}
    <CloseButton class={styles['wizard-close']} onclick={cancel} />
    <h2 id={headingId} tabindex="-1" bind:this={headingEl}>
      {course.departmentAbbr}
      {course.number}
      <span class={styles['wizard-course-name']}>{course.name}</span>
    </h2>
  </div>

  {#if filterDescriptions.length > 0}
    <div class={styles['wizard-filter-status']}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="currentColor"
        class={styles['filter-icon']}
      >
        <path stroke="none" d="M0 0h24v24H0z" fill="none" />
        <path
          d="M20 3h-16a1 1 0 0 0 -1 1v2.227l.008 .223a3 3 0 0 0 .772 1.795l4.22 4.641v8.114a1 1 0 0 0 1.316 .949l6 -2l.108 -.043a1 1 0 0 0 .576 -.906v-6.586l4.121 -4.12a3 3 0 0 0 .879 -2.123v-2.171a1 1 0 0 0 -1 -1z"
        />
      </svg>
      <span class={styles['filter-text']}>
        Filters:
        {#each filterDescriptions as desc, i (i)}
          {#if i > 0}<span class={styles['filter-separator']}>●</span
            >{/if}{desc}
        {/each}
      </span>
    </div>
  {/if}

  {#if availableSteps.length > 1}
    <div class={styles['wizard-breadcrumbs']}>
      {#each availableSteps as step, i (step)}
        {#if i > 0}
          <span class={styles['breadcrumb-arrow']}
            >{@html getInlineSVG(
              'ARROW_BAR_RIGHT',
              'breadcrumb-arrow-icon',
            )}</span
          >
        {/if}
        <button
          class={[
            styles['wizard-breadcrumb'],
            {
              [styles['active']]: step === currentStep,
              [styles['completed']]: !!selections[step],
            },
          ]}
          data-step={step}
          disabled={step === currentStep}
          onclick={() => wizardState.jumpToStep(step)}
        >
          <span class={styles['breadcrumb-label']}>{STEP_LABELS[step]}</span>
          {#if selections[step]}<span class={styles['breadcrumb-check']}>✓</span
            >{/if}
        </button>
      {/each}
    </div>
  {/if}

  <div class={styles['wizard-content']}>
    {#key currentStep}
      <div
        class={styles['wizard-step']}
        data-step={currentStep}
        in:slideX|global={{ from: dirSign, duration: 250 }}
      >
        {#if scheduleYearMismatch}
          <div class={styles['wizard-filtered-notice']}>
            <span class={styles['wizard-filtered-notice-text']}>
              This course is from {scheduleYearMismatch.courseYear}-{scheduleYearMismatch.courseYear +
                1}, but this schedule is for {scheduleYearMismatch.scheduleYear}-{scheduleYearMismatch.scheduleYear +
                1}. Its sections can't be placed here.
            </span>
            <button
              class={styles['wizard-filtered-notice-btn']}
              onclick={() => componentWizardService.offerYearSwitch(course)}
              >Switch schedule</button
            >
          </div>
        {:else if optionInfo.filtered.length === 0}
          {@render filteredNotice()}
        {:else}
          <h3 class={styles['wizard-step-title']}>
            {STEP_TITLES[currentStep]}
          </h3>
          {#each termGroups as group (group.term)}
            <div class={styles['wizard-term-separator']}>
              {getTermName(group.term)}
            </div>
            <div class={styles['wizard-sections-grid']}>
              {#each group.sections as section, i (section.crn)}
                {@const meetings = sectionMeetings(section)}
                {@const professor =
                  instructorsOf(section).join('; ') || 'Not Assigned'}
                {@const rmp =
                  professor !== 'Not Assigned'
                    ? rateMyProfessorService.getRatingDisplay(professor)
                    : null}
                {@const rmpUrl =
                  professor !== 'Not Assigned'
                    ? rateMyProfessorService.getProfessorRMPUrl(professor)
                    : null}
                {@const selected = selections[currentStep]?.crn === section.crn}
                <div
                  class={[
                    styles['wizard-section-card'],
                    { [styles['selected']]: selected },
                  ]}
                  data-crn={section.crn}
                  in:slideX|global={{
                    from: dirSign,
                    duration: 250,
                    delay: (group.startIndex + i) * 40,
                  }}
                  onintroend={e =>
                    (e.currentTarget as HTMLElement).setAttribute(
                      'data-settled',
                      '',
                    )}
                  role="button"
                  tabindex="0"
                  onclick={() => selectSection(section)}
                  onkeydown={e =>
                    e.target === e.currentTarget &&
                    (e.key === 'Enter' || e.key === ' ') &&
                    (e.preventDefault(), selectSection(section))}
                  onmouseenter={() => hoverPreview(section)}
                  onmouseleave={clearHoverPreview}
                >
                  <div class={styles['section-card-header']}>
                    <span class={styles['section-card-number']}
                      >{section.number}</span
                    >
                  </div>

                  {#each meetings as period, m (m)}
                    {#if isAsyncPeriod(period)}
                      <div class={styles['section-card-async-badge']}>
                        {@html getInlineSVG('CLOCK', 'async-icon')}
                        Asynchronous
                      </div>
                    {:else}
                      <div class={styles['section-card-time']}>
                        <strong>{Array.from(period.days).join('')}</strong>
                        {period.startTime.displayTime} - {period.endTime
                          .displayTime}
                      </div>
                      <div class={styles['section-card-location']}>
                        {period.location || 'TBA'}
                      </div>
                    {/if}
                  {:else}
                    <div class={styles['section-card-time']}>
                      <strong>TBA</strong>
                    </div>
                  {/each}

                  <div class={styles['section-card-professor']}>
                    {#if rmpUrl}
                      <a
                        href={rmpUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="professor-link"
                        onclick={e => e.stopPropagation()}>{professor}</a
                      >
                    {:else}
                      {professor}
                    {/if}
                    {#if rmp}
                      <div
                        class={styles['rmp-badge']}
                        title="Rate My Professor: {rmp.rating}/5.0 ({rmp.numRatings} ratings)"
                      >
                        <span
                          class={[
                            styles['rmp-rating'],
                            styles[getRmpRatingClass(rmp.rating)],
                          ]}>★ {rmp.rating}</span
                        >
                        <span class={styles['rmp-details']}>
                          {rmp.difficulty}/5 difficulty{rmp.wouldTakeAgain
                            ? ` • ${rmp.wouldTakeAgain} would take again`
                            : ''}
                        </span>
                      </div>
                    {/if}
                  </div>

                  <div class={styles['section-card-footer']}>
                    <span
                      class={[
                        styles['section-card-seats'],
                        { [styles['full']]: section.seatsAvailable <= 0 },
                      ]}
                    >
                      {getSeatsInfo(section)}
                    </span>
                    <span class={styles['section-card-crn']}
                      >CRN: {section.crn}</span
                    >
                  </div>

                  {#if selected}<div
                      class={styles['section-card-selected-badge']}
                    >
                      ✓ Selected
                    </div>{/if}
                </div>
              {/each}
            </div>
          {/each}

          {#if hiddenCount > 0}
            {@render filteredNotice()}
          {/if}
        {/if}
      </div>
    {/key}
  </div>

  <div class={styles['wizard-footer']}>
    <button
      class={[styles['wizard-btn'], styles['wizard-btn-secondary']]}
      onclick={e => singleClick(e, prev)}
      style:visibility={isFirstStep ? 'hidden' : 'visible'}
    >
      Back
    </button>
    <button
      class={[styles['wizard-btn'], styles['wizard-btn-text']]}
      onclick={cancel}>Cancel</button
    >
    {#if scheduleYearMismatch}
      <!-- Nothing to pick or finish: the cards are replaced by the notice. -->
    {:else if hasSelection || isLastStep}
      <button
        id="wizard-next-btn"
        class={[styles['wizard-btn'], styles['wizard-btn-primary']]}
        onclick={e => singleClick(e, isLastStep ? tryComplete : next)}
      >
        {isLastStep ? 'Finish' : 'Next'}
      </button>
    {:else}
      <button
        class={[styles['wizard-btn'], styles['wizard-btn-secondary']]}
        onclick={e => singleClick(e, next)}>Skip</button
      >
    {/if}
  </div>
</div>

{#snippet filteredNotice()}
  <div class={styles['wizard-filtered-notice']}>
    <span class={styles['wizard-filtered-notice-text']}>
      {hiddenCount}
      {hiddenCount === 1 ? 'section' : 'sections'} hidden by filters
    </span>
    <button class={styles['wizard-filtered-notice-btn']} onclick={clearFilters}
      >Clear Filters</button
    >
  </div>
{/snippet}
