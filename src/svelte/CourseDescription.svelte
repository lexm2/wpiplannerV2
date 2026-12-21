<script lang="ts">
  import styles from '../styles/components/right-panel.module.css';
  import { getInlineSVG } from '../utils/iconPaths';
  import SectionSummary from './ui/SectionSummary.svelte';
  import { courseListState } from './courseListState.svelte';
  import { formatCredits } from './selectedCourseUtils';
  import { discussionsOf, isLabOnly, labsOf } from './wizardLogic';
  import { effectiveCategory } from '../utils/alternatingYears';
  import type { Course, Section } from '../types/types';

  let { course }: { course: Course } = $props();

  const CATEGORY_DESCRIPTIONS: Record<1 | 2 | 3, string> = {
    1: 'Cat. I courses cover core material of interest to large numbers of students and are offered at least once a year.',
    2: 'Cat. II courses are offered at least every other year.',
    3: 'Cat. III courses are offered at the discretion of the department or program.',
  };

  const credits = $derived(formatCredits(course));
  const category = $derived(effectiveCategory(course));
  const yearLabel = $derived(
    course.academicYear
      ? `${course.academicYear}-${course.academicYear + 1}`
      : '',
  );

  interface Tab {
    id: string;
    label: string;
    heading: string;
    /** What one of its sections is called. */
    kind: string;
    sections: Section[];
  }

  // One tab for each kind of section the course has.
  const tabs = $derived.by<Tab[]>(() => {
    const lectures = (course.lectures ?? []).map(lg => lg.section);
    const labs = isLabOnly(course) ? 'Lab Sections' : 'Labs';
    return [
      {
        id: 'lectures',
        label: 'Lectures',
        heading: 'Available Lectures',
        kind: 'Lecture',
        sections: lectures.filter(s => !s.isInterestList),
      },
      {
        id: 'discussions',
        label: 'Discussions',
        heading: 'Available Discussions',
        kind: 'Discussion',
        sections: discussionsOf(course),
      },
      {
        id: 'labs',
        label: labs,
        heading: `Available ${labs}`,
        kind: 'Lab',
        sections: labsOf(course),
      },
      {
        id: 'interest-lists',
        label: 'Interest Lists',
        heading: 'Interest Lists',
        kind: 'Interest List',
        sections: lectures.filter(s => s.isInterestList),
      },
    ].filter(tab => tab.sections.length > 0);
  });

  // Manual tab changes hold until the next course or section request.
  let activeId = $derived.by(() => {
    const target = courseListState.sectionTarget;
    return (
      (target && tabs.find(tab => tab.sections.some(s => s.crn === target.crn)))
        ?.id ?? tabs[0]?.id
    );
  });
  const activeTab = $derived(tabs.find(tab => tab.id === activeId));
</script>

<button
  class={styles['back']}
  onclick={() => (courseListState.selectedCourse = null)}
  >{@html getInlineSVG('CHEVRON_LEFT', 'inline-chevron')} Catalog overview</button
>
<div class={styles['course-info']}>
  <h2 class={styles['course-desc-title']}>{course.name}</h2>
  <div class={styles['course-code']}>
    {course.departmentAbbr}{course.number} ({credits})
  </div>
  {#if course.crossListedWith.length > 0}
    <div class={styles['course-cross-listed']}>
      Also listed as {course.crossListedWith.join(', ')}
    </div>
  {/if}
  <div class={styles['course-meta']}>
    {#if yearLabel}<div class={styles['course-year']}>{yearLabel}</div>{/if}
    {#if category != null}
      <div class={styles['course-category']}>
        Cat {category}
        <div class={styles['course-category-tooltip']}>
          {CATEGORY_DESCRIPTIONS[category]}
        </div>
      </div>
    {/if}
  </div>
</div>
<div class={styles['course-description-text']}>{course.description}</div>

{#if activeTab}
  <div class={styles['course-components-section']}>
    <div class={styles['component-tabs']} role="tablist">
      {#each tabs as tab (tab.id)}
        <button
          class={[
            styles['component-tab'],
            { [styles['active']]: activeId === tab.id },
          ]}
          data-tab={tab.id}
          role="tab"
          aria-selected={activeId === tab.id}
          onclick={() => (activeId = tab.id)}>{tab.label}</button
        >
      {/each}
    </div>
    <div class={styles['component-tab-content']}>
      <div
        class={[styles['tab-panel'], styles['active']]}
        data-panel={activeTab.id}
        role="tabpanel"
      >
        <h3>{activeTab.heading} ({activeTab.sections.length})</h3>
        <div class={styles['sections-list']}>
          {#each activeTab.sections as section (section.crn)}
            <div
              class="planner-card"
              aria-current={section.crn === courseListState.sectionTarget?.crn
                ? 'true'
                : undefined}
            >
              <SectionSummary {section} kind={activeTab.kind} />
            </div>
          {/each}
        </div>
      </div>
    </div>
  </div>
{/if}
