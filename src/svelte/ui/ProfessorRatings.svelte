<script lang="ts">
  import type { RatingSummary } from '../../services/external/RateMyProfessorService';

  let { ratings }: { ratings: RatingSummary } = $props();

  const band = $derived(
    ratings.rating >= 4 ? 'excellent' : ratings.rating >= 3 ? 'good' : 'poor',
  );
</script>

<dl
  title="Rate My Professor · {ratings.numRatings} {ratings.numRatings === 1
    ? 'rating'
    : 'ratings'} · Rating and difficulty out of 5"
>
  <div>
    <dt>Rating</dt>
    <dd data-rating={band}>
      {ratings.rating.toFixed(1)}
    </dd>
  </div>
  <div>
    <dt>Difficulty</dt>
    <dd>{ratings.difficulty.toFixed(1)}</dd>
  </div>
  {#if ratings.wouldTakeAgain !== null}
    <div>
      <dt>Would retake</dt>
      <dd>{ratings.wouldTakeAgain}%</dd>
    </div>
  {/if}
</dl>

<style>
  dl {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    text-align: center;
    margin: var(--space-2) 0 0;
    padding: var(--space-2) 0;
    border-radius: var(--radius-control);
    background: var(--color-background-alt);
    line-height: 1.2;
  }
  dl div {
    display: flex;
    flex-direction: column-reverse;
    align-items: center;
    padding: 0 var(--space-1);
    gap: 0.1rem;
  }
  dl div + div {
    border-inline-start: 1px solid var(--color-border);
  }
  dt {
    color: var(--color-text-secondary);
    font-size: var(--font-size-caption);
  }
  dd {
    margin: 0;
    font-size: var(--font-size-body);
    font-weight: var(--font-weight-heavy);
    font-variant-numeric: tabular-nums;
    color: var(--color-text);
  }
  dd[data-rating='excellent'] {
    color: var(--color-success);
  }
  dd[data-rating='good'] {
    color: var(--color-warning);
  }
  dd[data-rating='poor'] {
    color: var(--color-error);
  }
</style>
