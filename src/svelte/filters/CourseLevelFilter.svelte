<script lang="ts">
  import SegmentButton from '../ui/SegmentButton.svelte';
  import ModalSection from '../modals/ModalSection.svelte';
  import type { FilterService } from '../../services/filtering/FilterService';
  import { slideFade } from '../transitions';
  import { UNDERGRAD_LEVELS } from '../../types/filters';
  import type { GraduateLevelFilterCriteria } from '../../types/filters';

  let { filterService }: { filterService: FilterService } = $props();

  type Level = 'all' | 'undergraduate' | 'graduate';

  const currentLevel = $derived<Level>(
    filterService.getCriteria<GraduateLevelFilterCriteria>('graduateLevel')
      ?.level ?? 'all',
  );

  const currentUndergradLevel = $derived(
    filterService.getCriteria<GraduateLevelFilterCriteria>('graduateLevel')
      ?.undergradLevel,
  );

  function setLevel(level: Level): void {
    if (level === 'all') filterService.removeFilter('graduateLevel');
    else filterService.addFilter('graduateLevel', { level });
  }

  function setUndergradLevel(
    undergradLevel: GraduateLevelFilterCriteria['undergradLevel'],
  ): void {
    filterService.addFilter(
      'graduateLevel',
      undergradLevel === undefined
        ? { level: 'undergraduate' }
        : { level: 'undergraduate', undergradLevel },
    );
  }
</script>

<ModalSection title="Course Level">
  <div class="filter-segmented-control" role="group" aria-label="Course level">
    <SegmentButton
      selected={currentLevel === 'all'}
      onclick={() => setLevel('all')}>All</SegmentButton
    >
    <SegmentButton
      selected={currentLevel === 'undergraduate'}
      onclick={() => setLevel('undergraduate')}>Undergrad</SegmentButton
    >
    <SegmentButton
      selected={currentLevel === 'graduate'}
      onclick={() => setLevel('graduate')}>Graduate</SegmentButton
    >
  </div>
  {#if currentLevel === 'undergraduate'}
    <div
      class="filter-segmented-control filter-segmented-sub"
      role="group"
      aria-label="Undergraduate level"
      transition:slideFade={{ duration: 150 }}
    >
      <SegmentButton
        selected={currentUndergradLevel === undefined}
        onclick={() => setUndergradLevel(undefined)}>All</SegmentButton
      >
      {#each UNDERGRAD_LEVELS as lvl (lvl)}
        <SegmentButton
          selected={currentUndergradLevel === lvl}
          onclick={() => setUndergradLevel(lvl)}>{lvl}</SegmentButton
        >
      {/each}
    </div>
  {/if}
</ModalSection>
