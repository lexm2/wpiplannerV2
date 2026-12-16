<script lang="ts">
  import { onDestroy } from 'svelte';
  import DualRangeSlider from './DualRangeSlider.svelte';
  import Field from '../ui/Field.svelte';
  import ModalSection from '../modals/ModalSection.svelte';
  import type { FilterService } from '../../services/filtering/FilterService';
  import type { RMPRatingFilterCriteria } from '../../types/filters';

  let { filterService }: { filterService: FilterService } = $props();

  // Read the active criteria ONCE at mount; the sliders own their values after
  // that and write back to the service (debounced).
  // Intentional one-time seed read; the directive below is load-bearing.
  // svelte-ignore state_referenced_locally
  const initial: RMPRatingFilterCriteria =
    filterService.getCriteria<RMPRatingFilterCriteria>('rmpRating') ?? {};

  let ratingMin = $state(initial.minRating ?? 0);
  let ratingMax = $state(initial.maxRating ?? 5);
  let difficultyMin = $state(initial.minDifficulty ?? 0);
  let difficultyMax = $state(initial.maxDifficulty ?? 5);
  let retakeMin = $state(initial.minWouldTakeAgain ?? 0);
  let retakeMax = $state(initial.maxWouldTakeAgain ?? 100);
  let includeWithoutData = $state(initial.includeWithoutData ?? true);

  function writeFilter(): void {
    const isDefault =
      ratingMin === 0 &&
      ratingMax === 5 &&
      difficultyMin === 0 &&
      difficultyMax === 5 &&
      retakeMin === 0 &&
      retakeMax === 100 &&
      includeWithoutData === true;

    if (isDefault) {
      filterService.removeFilter('rmpRating');
    } else {
      filterService.addFilter('rmpRating', {
        minRating: ratingMin,
        maxRating: ratingMax,
        minDifficulty: difficultyMin,
        maxDifficulty: difficultyMax,
        minWouldTakeAgain: retakeMin,
        maxWouldTakeAgain: retakeMax,
        includeWithoutData,
      });
    }
  }

  // 300ms debounce: any slider drag / checkbox flip resets the timer. The
  // effect depends only on local state, so writing to the service can't
  // re-trigger it. The first run is the mount seed, which is already what the
  // service holds, so it writes nothing.
  let pending: ReturnType<typeof setTimeout> | undefined;
  let seeded = false;

  /** Write a pending change now. FilterPanel calls this before it generates
   * or resets; unmounting calls it so closing the modal keeps the change. */
  export function flush(): void {
    if (pending === undefined) return;
    clearTimeout(pending);
    pending = undefined;
    writeFilter();
  }

  $effect(() => {
    ratingMin;
    ratingMax;
    difficultyMin;
    difficultyMax;
    retakeMin;
    retakeMax;
    includeWithoutData;
    if (!seeded) {
      seeded = true;
      return;
    }
    clearTimeout(pending);
    pending = setTimeout(() => {
      pending = undefined;
      writeFilter();
    }, 300);
  });

  onDestroy(flush);
</script>

<ModalSection title="Rate My Professor">
  <div class="filter-slider-container">
    <Field
      group
      label="Rating"
      controlId="rmp-rating"
      fieldClass="filter-slider-group"
    >
      <div class="filter-slider-values">
        <span>{ratingMin.toFixed(1)}</span>
        <span>-</span>
        <span>{ratingMax.toFixed(1)}</span>
        <span class="filter-input-hint">stars</span>
      </div>
      <DualRangeSlider
        min={0}
        max={5}
        step={0.1}
        bind:minValue={ratingMin}
        bind:maxValue={ratingMax}
        leftLabel="Minimum Rating"
        rightLabel="Maximum Rating"
      />
    </Field>
    <Field
      group
      label="Difficulty"
      controlId="rmp-difficulty"
      fieldClass="filter-slider-group"
    >
      <div class="filter-slider-values">
        <span>{difficultyMin.toFixed(1)}</span>
        <span>-</span>
        <span>{difficultyMax.toFixed(1)}</span>
        <span class="filter-input-hint">scale</span>
      </div>
      <DualRangeSlider
        min={0}
        max={5}
        step={0.1}
        bind:minValue={difficultyMin}
        bind:maxValue={difficultyMax}
        leftLabel="Minimum Difficulty"
        rightLabel="Maximum Difficulty"
      />
    </Field>
    <Field
      group
      label="Would Take Again"
      controlId="rmp-retake"
      fieldClass="filter-slider-group"
    >
      <div class="filter-slider-values">
        <span>{retakeMin}</span>
        <span>-</span>
        <span>{retakeMax}</span>
        <span class="filter-input-hint">%</span>
      </div>
      <DualRangeSlider
        min={0}
        max={100}
        step={1}
        bind:minValue={retakeMin}
        bind:maxValue={retakeMax}
        leftLabel="Minimum Would Take Again"
        rightLabel="Maximum Would Take Again"
      />
    </Field>
  </div>
  <label class="filter-toggle-label filter-subsection">
    <input
      type="checkbox"
      class="filter-toggle"
      bind:checked={includeWithoutData}
    />
    <span class="filter-toggle-text">Include professors without RMP data</span>
  </label>
  <div class="filter-hint">
    <small>Note: Filters are off when at default ranges.</small>
  </div>
</ModalSection>
