<script lang="ts">
  import styles from '../../styles/components/badges.module.css';
  import type { SeatStatus } from '../../utils/seats';
  import { semesterTermLabel } from '../../utils/typeGuards';

  // Catalog disclosures, scheduler toggles and read-only calendar labels
  // share one shape. The parent owns the action and its selection state.
  let {
    term,
    courseId,
    label,
    title = semesterTermLabel(term),
    status = 'neutral',
    expanded,
    pressed,
    onclick,
  }: {
    term: string;
    courseId?: string;
    label?: string;
    title?: string;
    status?: SeatStatus | 'neutral' | 'unavailable';
    expanded?: boolean;
    pressed?: boolean;
    onclick?: (event: MouseEvent) => void;
  } = $props();
</script>

{#if onclick && status !== 'unavailable'}
  <button
    type="button"
    class={[styles.badge, styles.term, { [styles.selected]: pressed }]}
    data-term-badge
    data-term={term}
    data-course-id={courseId}
    data-status={status}
    aria-label={label}
    aria-expanded={expanded}
    aria-pressed={pressed}
    {title}
    onclick={event => {
      event.stopPropagation();
      onclick?.(event);
    }}>{term}</button
  >
{:else}
  <span
    class={[styles.badge, styles.term]}
    data-term-badge
    data-term={term}
    data-course-id={courseId}
    data-status={status}
    title={status === 'unavailable' ? 'Not offered' : title}>{term}</span
  >
{/if}
