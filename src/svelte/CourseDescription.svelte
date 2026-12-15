<script lang="ts">
  import styles from '../styles/components/right-panel.module.css';
  import { rateMyProfessorService } from '../services/external/RateMyProfessorService';
  import { getInlineSVG } from '../utils/iconPaths';
  import { seatsLabel } from '../utils/courseUtils';
  import { instructorsOf } from '../core/filtering/filters/RMPRatingFilter';
  import { courseListState } from './courseListState.svelte';
  import { formatCredits } from './selectedCourseUtils';
  import { isAsyncPeriod, sectionMeetings } from './wizardLogic';
  import { effectiveCategory } from '../utils/alternatingYears';
  import type { CourseDataService } from '../services/data/courseDataService';
  import type { Course, Section } from '../types/types';

  let {
    courseDataService,
  }: {
    courseDataService: CourseDataService;
  } = $props();

  const CATEGORY_DESCRIPTIONS: Record<1 | 2 | 3, string> = {
    1: 'Cat. I courses cover core material of interest to large numbers of students and are offered at least once a year.',
    2: 'Cat. II courses are offered at least every other year.',
    3: 'Cat. III courses are offered at the discretion of the department or program.',
  };

  const course = $derived(courseListState.selectedCourse);

  const credits = $derived(course ? formatCredits(course) : '');
  const category = $derived(course ? effectiveCategory(course) : null);
  const yearLabel = $derived(
    course?.academicYear
      ? `${course.academicYear}-${course.academicYear + 1}`
      : '',
  );

  const isHierarchical = $derived(
    course ? courseDataService.isHierarchicalCourse(course) : false,
  );
  const isLabOnly = $derived(
    course ? courseDataService.isLabOnlyCourse(course) : false,
  );

  // The course's lecture groups, computed once per course change and reused by
  // every tab-visibility derived + sectionsForTab below.
  const lectures = $derived(
    course ? courseDataService.getLecturesForCourse(course) : [],
  );

  const showLectures = $derived(isHierarchical);
  const showDiscussions = $derived(
    isHierarchical && lectures.some(lg => lg.compatibleDiscussions.length > 0),
  );
  const showLabs = $derived(
    course
      ? isHierarchical
        ? lectures.some(lg => lg.compatibleLabs.length > 0)
        : isLabOnly
      : false,
  );
  const showInterestLists = $derived(
    isHierarchical && lectures.some(lg => lg.section.isInterestList),
  );

  const showTabs = $derived(isHierarchical || isLabOnly);

  interface TabDef {
    id: string;
    label: string;
  }
  const tabs = $derived.by<TabDef[]>(() => {
    const all: { id: string; label: string; show: boolean }[] = [
      { id: 'lectures', label: 'Lectures', show: showLectures },
      { id: 'discussions', label: 'Discussions', show: showDiscussions },
      {
        id: 'labs',
        label: isLabOnly ? 'Lab Sections' : 'Labs',
        show: showLabs,
      },
      {
        id: 'interest-lists',
        label: 'Interest Lists',
        show: showInterestLists,
      },
    ];
    return all.filter(t => t.show).map(({ id, label }) => ({ id, label }));
  });

  // Active tab resets to the first visible tab whenever the course changes;
  // clicking a tab overrides it until then.
  let activeTab = $derived(tabs[0]?.id ?? 'lectures');

  interface SectionGroup {
    heading: string;
    type: string;
    sections: Section[];
  }

  // A lab or discussion open to several lectures is listed under each.
  function uniqueByCrn(sections: Section[]): Section[] {
    return [...new Map(sections.map(s => [s.crn, s])).values()];
  }

  function sectionsForTab(c: Course, tabId: string): SectionGroup {
    if (tabId === 'lectures') {
      const lectureGroups = lectures.filter(lg => !lg.section.isInterestList);
      return {
        heading: `Available Lectures (${lectureGroups.length})`,
        type: 'Lecture',
        sections: lectureGroups.map(lg => lg.section),
      };
    }
    if (tabId === 'discussions') {
      const discussions = uniqueByCrn(
        lectures.flatMap(lg => lg.compatibleDiscussions),
      );
      return {
        heading: `Available Discussions (${discussions.length})`,
        type: 'Discussion',
        sections: discussions,
      };
    }
    if (tabId === 'labs') {
      if (courseDataService.isLabOnlyCourse(c)) {
        const labs = courseDataService.getStandaloneLabs(c);
        return {
          heading: `Available Lab Sections (${labs.length})`,
          type: 'Lab',
          sections: labs,
        };
      }
      const labs = uniqueByCrn(lectures.flatMap(lg => lg.compatibleLabs));
      return {
        heading: `Available Labs (${labs.length})`,
        type: 'Lab',
        sections: labs,
      };
    }
    if (tabId === 'interest-lists') {
      const interestLists = lectures.filter(lg => lg.section.isInterestList);
      return {
        heading: `Interest Lists (${interestLists.length})`,
        type: 'Interest List',
        sections: interestLists.map(lg => lg.section),
      };
    }
    return { heading: '', type: '', sections: [] };
  }

  const activeGroup = $derived(
    course ? sectionsForTab(course, activeTab) : null,
  );

  // Each instructor on their own, with the Rate My Professor link and ratings
  // where it has them.
  function sectionProfessors(section: Section) {
    return instructorsOf(section).map(name => {
      const ratings = rateMyProfessorService.getRatingDisplay(name);
      return {
        name,
        url: rateMyProfessorService.getProfessorRMPUrl(name),
        ratings: ratings
          ? `${ratings.rating} rating, ${ratings.difficulty} difficulty` +
            (ratings.wouldTakeAgain
              ? `, ${ratings.wouldTakeAgain} would retake`
              : '')
          : null,
        count: ratings?.numRatings,
      };
    });
  }
</script>

{#if !course}
  <div class="empty-state">Select a course to view description</div>
{:else}
  <div class={styles['course-info']}>
    <div class={styles['course-desc-title']}>{course.name}</div>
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

  {#if showTabs}
    <div class={styles['course-components-section']}>
      <div class={styles['component-tabs']} role="tablist">
        {#each tabs as tab (tab.id)}
          <button
            class={[
              styles['component-tab'],
              { [styles['active']]: activeTab === tab.id },
            ]}
            data-tab={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            onclick={() => (activeTab = tab.id)}>{tab.label}</button
          >
        {/each}
      </div>
      <div class={styles['component-tab-content']}>
        {#if activeGroup}
          <div
            class={[styles['tab-panel'], styles['active']]}
            data-panel={activeTab}
            role="tabpanel"
          >
            <h3>{activeGroup.heading}</h3>
            <div class={styles['sections-list']}>
              {#each activeGroup.sections as section (section.crn)}
                {@const interest = section.isInterestList}
                {@const professors = sectionProfessors(section)}
                <div class={styles['section-list-item']}>
                  <div class={styles['section-header']}>
                    <span class={styles['section-number']}
                      >{section.number}</span
                    >
                    {#if !interest}<span class={styles['section-type']}
                        >{activeGroup.type}</span
                      >{/if}
                    <span class={styles['section-crn']}>CRN: {section.crn}</span
                    >
                  </div>
                  <div class={styles['section-details']}>
                    {#if interest}
                      <!-- interest lists have no time/location -->
                    {:else}
                      {#each sectionMeetings(section) as period, m (m)}
                        {#if isAsyncPeriod(period)}
                          <div class="section-card-async-badge">
                            {@html getInlineSVG('CLOCK', 'async-icon')}
                            Asynchronous
                          </div>
                        {:else}
                          <div class={styles['section-time']}>
                            <strong
                              >{Array.from(period.days)
                                .join(', ')
                                .toUpperCase()}</strong
                            >
                            {period.startTime.displayTime} - {period.endTime
                              .displayTime}
                          </div>
                          <div class={styles['section-location']}>
                            {period.location || 'TBA'}
                          </div>
                        {/if}
                      {:else}
                        <div class={styles['section-time']}>
                          <strong>TBA</strong> TBA
                        </div>
                        <div class={styles['section-location']}>TBA</div>
                      {/each}
                    {/if}
                    {#if !interest}
                      <div class={styles['section-professor']}>
                        {#each professors as prof (prof.name)}
                          <div>
                            {#if prof.url}
                              <a
                                href={prof.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                class="professor-link">{prof.name}</a
                              >
                            {:else}
                              {prof.name}
                            {/if}
                            {#if prof.ratings}
                              <span
                                class={styles['professor-rating']}
                                title="From {prof.count} Rate My Professor ratings"
                                >{prof.ratings}</span
                              >
                            {/if}
                          </div>
                        {:else}
                          Not Assigned
                        {/each}
                      </div>
                    {/if}
                    <div class={styles['section-seats']}>
                      Seats: {seatsLabel(section)}
                      {#if section.actualWaitlist > 0}(Waitlist: {section.actualWaitlist}/{section.maxWaitlist}){/if}
                    </div>
                  </div>
                </div>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    </div>
  {/if}
{/if}
