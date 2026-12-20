<script lang="ts">
  import badges from '../styles/components/badges.module.css';
  import listStyles from '../styles/components/course-list.module.css';
  import { NO_INSTRUCTOR } from '../utils/sectionDisplay';
  import ProfessorList from './ui/ProfessorList.svelte';
  import type { TermSections } from './courseView';

  // One term's sections under a course row. The buttons carry no handler of
  // their own: their click bubbles to the row, which opens the course details.
  let {
    sections,
    courseLabel,
  }: { sections: TermSections; courseLabel: string } = $props();
</script>

<div
  class={listStyles['term-sections-container']}
  data-term={sections.term}
  data-term-sections
>
  {#each sections.badges as badge (badge.key)}
    {@const full = badge.status === 'full'}
    <span
      class={[badges.badge, listStyles['section-badge']]}
      data-status={badge.status}
      data-section={badge.number}
      data-crn={badge.crn}
      data-section-badge
      title={`${badge.number}: ${badge.instructors.join(', ') || NO_INSTRUCTOR}${full ? ' (full)' : ''}`}
    >
      <button
        type="button"
        class={listStyles['section-number']}
        aria-label={`View ${courseLabel} details, section ${badge.number}${full ? ', full' : ''}`}
        >{badge.number}</button
      >
      <span class={listStyles['section-instructors']}>
        <ProfessorList names={badge.instructors} />
      </span>
      {#if full}<span>Full</span>
      {:else if badge.status === 'interest'}<span>Interest list</span>{/if}
    </span>
  {/each}
  {#if sections.overflow > 0}
    <button
      type="button"
      class={badges.badge}
      data-section-badge
      title="View course details for all sections"
      >+{sections.overflow} more</button
    >
  {/if}
</div>
