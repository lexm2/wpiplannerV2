<script lang="ts">
  import type { Snippet } from 'svelte';
  import TermBadge from './TermBadge.svelte';
  import styles from '../../styles/components/event-rows.module.css';

  let {
    title,
    when,
    time,
    terms,
    tags,
    description,
    children,
  }: {
    title: string;
    when: string;
    time: string;
    terms?: readonly string[];
    tags?: Snippet;
    description?: string;
    children?: Snippet;
  } = $props();
</script>

<span class={styles['row-main']}>
  <span class={styles['row-title']}>{title} {@render tags?.()}</span>
  {#if description}<span class={styles.description}>{description}</span>{/if}
  <span class={styles['row-meta']}>
    <span>{when}</span>
    <span>{time}</span>
    {#if terms?.length}
      <span class={styles.badges}>
        {#each terms as term (term)}<TermBadge {term} />{/each}
      </span>
    {/if}
  </span>
  {@render children?.()}
</span>
