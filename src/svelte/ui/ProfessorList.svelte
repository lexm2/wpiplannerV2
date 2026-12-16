<script lang="ts">
  import { NO_INSTRUCTOR } from '../../utils/sectionDisplay';
  import ProfessorLink from './ProfessorLink.svelte';

  // Names on one line, for views with no room for SectionInstructors' ratings.
  let { names }: { names: string[] } = $props();
</script>

{#each names as name, i (name)}
  {#if i > 0},
  {/if}
  <ProfessorLink {name} />
{:else}
  {NO_INSTRUCTOR}
{/each}
