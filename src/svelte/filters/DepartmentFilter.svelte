<script lang="ts">
  import Button from '../ui/Button.svelte';
  import {
    getDepartmentCategory,
    CATEGORY_ORDER,
  } from '../../utils/departmentUtils';
  import ModalSection from '../modals/ModalSection.svelte';
  import { appState } from '../../core/state/appState.svelte';
  import { foldText } from '../../utils/search/text';
  import TextField from '../ui/TextField.svelte';
  import type { FilterService } from '../../services/filtering/FilterService';
  import type { Course } from '../../types/types';
  import type { DepartmentFilterCriteria } from '../../types/filters';

  let {
    filterService,
    allCourses,
  }: { filterService: FilterService; allCourses: Course[] } = $props();

  let isCategoryMode = $state(false);
  let search = $state('');

  const allDepartments = $derived(
    [...new Set(allCourses.map(c => c.departmentAbbr))].sort(),
  );

  const activeDepartments = $derived<string[]>(
    filterService.getCriteria<DepartmentFilterCriteria>('department')
      ?.departments ?? [],
  );

  type Item = { value: string; checked: boolean; indeterminate: boolean };

  // Either individual departments or one entry per category (with tri-state).
  const items = $derived.by<Item[]>(() => {
    if (isCategoryMode) {
      return CATEGORY_ORDER.filter(c => c !== 'Other').map(category => {
        const depts = allDepartments.filter(
          d => getDepartmentCategory(d) === category,
        );
        const selected = depts.filter(d => activeDepartments.includes(d));
        const allSelected =
          depts.length > 0 && selected.length === depts.length;
        const someSelected = selected.length > 0;
        return {
          value: category,
          checked: allSelected || someSelected,
          indeterminate: someSelected && !allSelected,
        };
      });
    }
    return allDepartments.map(d => ({
      value: d,
      checked: activeDepartments.includes(d),
      indeterminate: false,
    }));
  });

  // Abbreviation -> full name, so the list can be searched and read by the names
  // the sidebar shows.
  const departmentNames = $derived(
    new Map(appState.loadedDepartments.map(d => [d.abbreviation, d.name])),
  );

  const visibleItems = $derived.by<Item[]>(() => {
    const q = foldText(search.trim());
    if (!q) return items;
    return items.filter(it =>
      isCategoryMode
        ? foldText(it.value).includes(q)
        : departmentMatchesSearch(it.value, q),
    );
  });

  // Caller (visibleItems) only invokes this with a non-empty, already-folded
  // query, so no empty-query guard is needed here.
  function departmentMatchesSearch(dept: string, lq: string): boolean {
    return [
      dept,
      departmentNames.get(dept) ?? '',
      getDepartmentCategory(dept),
    ].some(text => foldText(text).includes(lq));
  }

  function writeDepartments(departments: string[]): void {
    if (departments.length > 0)
      filterService.addFilter('department', { departments });
    else filterService.removeFilter('department');
  }

  function departmentsIn(category: string): string[] {
    return allDepartments.filter(d => getDepartmentCategory(d) === category);
  }

  // Only the toggled entry's departments change. A category stands for all
  // of its departments, so a partly-selected one isn't expanded by a click
  // elsewhere, and departments outside the listed categories ('Other', or no
  // longer in the catalog) are kept.
  function toggleItem(value: string, checked: boolean): void {
    const changed = isCategoryMode ? departmentsIn(value) : [value];
    const rest = activeDepartments.filter(d => !changed.includes(d));
    writeDepartments(checked ? [...rest, ...changed] : rest);
  }

  function selectAll(): void {
    const listed = isCategoryMode
      ? items.flatMap(it => departmentsIn(it.value))
      : allDepartments;
    writeDepartments([...new Set([...activeDepartments, ...listed])]);
  }

  function selectNone(): void {
    writeDepartments([]);
  }

  // <input>.indeterminate is a property, not an attribute - set it imperatively.
  function indeterminate(node: HTMLInputElement, value: boolean) {
    node.indeterminate = value;
    return {
      update(v: boolean) {
        node.indeterminate = v;
      },
    };
  }
</script>

<ModalSection title="Departments">
  {#snippet actions()}
    <Button compact onclick={selectAll}>All</Button>
    <Button compact onclick={selectNone}>None</Button>
  {/snippet}
  <label class="toggle-switch-label">
    <input
      type="checkbox"
      class="toggle-switch"
      bind:checked={isCategoryMode}
    />
    <span class="toggle-switch-text">Search by Credit Requirements</span>
  </label>
  <div class="filter-search-container">
    <TextField
      type="search"
      panel
      ariaLabel={isCategoryMode ? 'Search categories' : 'Search departments'}
      placeholder={isCategoryMode
        ? 'Search categories...'
        : 'Search departments...'}
      bind:value={search}
    />
  </div>
  <div class="filter-checkbox-grid">
    {#each visibleItems as item (item.value)}
      <label
        class="department-checkbox-label"
        title={isCategoryMode ? undefined : departmentNames.get(item.value)}
      >
        <input
          type="checkbox"
          class="department-checkbox"
          checked={item.checked}
          use:indeterminate={item.indeterminate}
          onchange={e => toggleItem(item.value, e.currentTarget.checked)}
        />
        <span class="department-checkbox-text">{item.value}</span>
      </label>
    {/each}
  </div>
</ModalSection>
