<script lang="ts">
  import { rateMyProfessorService } from '../../services/external/RateMyProfessorService';
  import type { Section } from '../../types/types';
  import { instructorsOf, NO_INSTRUCTOR } from '../../utils/sectionDisplay';
  import ProfessorRatings from './ProfessorRatings.svelte';
  import ProfessorLink from './ProfessorLink.svelte';

  let { section }: { section: Section } = $props();
</script>

<div>
  {#each instructorsOf(section) as name (name)}
    {@const ratings = rateMyProfessorService.getRatings(name)}
    <div class="instructor">
      <ProfessorLink {name} />
      {#if ratings}
        <ProfessorRatings {ratings} />
      {/if}
    </div>
  {:else}
    <div class="instructor">{NO_INSTRUCTOR}</div>
  {/each}
</div>

<style>
  .instructor {
    font-size: var(--font-size-detail);
    color: var(--color-text-secondary);
  }
  .instructor + .instructor {
    margin-top: var(--space-2);
  }
</style>
