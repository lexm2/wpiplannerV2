import { describe, it, expect } from 'vitest';
import { flushSync, untrack } from 'svelte';
import { FilterService } from '../../src/services/filtering/FilterService';
import { DepartmentFilter } from '../../src/core/filtering/filters/DepartmentFilter';
import { TermFilter } from '../../src/core/filtering/filters/TermFilter';

/**
 * Validates the reactive wiring end-to-end: FilterService mutations flow
 * through its backing SvelteMap and re-run a Svelte effect, the path the
 * App.svelte effects use directly.
 *
 * `watchActiveFilters` tracks getActiveFilters() and skips the initial run, so
 * `run` fires only on subsequent changes.
 */
function watchActiveFilters(fs: FilterService, run: () => void): void {
  let first = true;
  $effect(() => {
    fs.getActiveFilters(); // establish/maintain dependency every run
    if (first) {
      first = false;
      return;
    }
    untrack(run);
  });
}

function newService(): FilterService {
  const fs = new FilterService();
  fs.registerFilter(new DepartmentFilter());
  fs.registerFilter(new TermFilter());
  return fs;
}

describe('FilterService reactivity', () => {
  it('re-runs a watcher on add / overwrite / remove / reset, skipping the initial run', () => {
    const cleanup = $effect.root(() => {
      const fs = newService();
      let runs = 0;
      let lastCount = -1;

      watchActiveFilters(fs, () => {
        runs += 1;
        lastCount = fs.getActiveFilters().length;
      });
      flushSync();
      expect(runs).toBe(0); // initial run is skipped

      fs.addFilter('department', { departments: ['CS'] });
      flushSync();
      expect(runs).toBe(1);
      expect(lastCount).toBe(1);

      fs.addFilter('department', { departments: ['CS', 'MA'] });
      flushSync();
      expect(runs).toBe(2);

      fs.addFilter('term', { terms: ['A'] });
      flushSync();
      expect(runs).toBe(3);
      expect(lastCount).toBe(2);

      fs.removeFilter('department');
      flushSync();
      expect(runs).toBe(4);
      expect(lastCount).toBe(1);

      fs.resetFilters();
      flushSync();
      expect(runs).toBe(5);
      expect(lastCount).toBe(0);
    });
    cleanup();
  });

  it('reflects criteria updates through getActiveFilters()', () => {
    const cleanup = $effect.root(() => {
      const fs = newService();
      let seenDisplay = '';

      watchActiveFilters(fs, () => {
        seenDisplay =
          fs.getActiveFilters().find(f => f.id === 'department')
            ?.displayValue ?? '';
      });
      flushSync();

      fs.addFilter('department', { departments: ['CS'] });
      flushSync();
      expect(seenDisplay).toBe('Department: CS');

      fs.addFilter('department', { departments: ['CS', 'MA'] });
      flushSync();
      expect(seenDisplay).toBe('Departments: CS, MA');
    });
    cleanup();
  });
});
