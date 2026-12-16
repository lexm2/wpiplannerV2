<script lang="ts">
  import ModalSection from '../modals/ModalSection.svelte';
  import FilterToggle from './FilterToggle.svelte';
  import type { FilterService } from '../../services/filtering/FilterService';
  import {
    readAvailability,
    setConflictFlags,
    writeAvailability,
  } from '../../services/filtering/availabilityCriteria';

  let { filterService }: { filterService: FilterService } = $props();

  const state = $derived(readAvailability(filterService));
</script>

<ModalSection title="Availability">
  <FilterToggle
    id="avoid-conflicts-filter"
    label="Hide class times that conflict with selected sections"
    checked={state.avoidConflicts}
    onchange={checked =>
      setConflictFlags(filterService, { avoidConflicts: checked })}
  />

  <FilterToggle
    id="available-only-filter"
    label="Show only sections with available seats"
    checked={state.availableOnly}
    onchange={checked =>
      writeAvailability(filterService, checked, state.minAvailable)}
  />
</ModalSection>
