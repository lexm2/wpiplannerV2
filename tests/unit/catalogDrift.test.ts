// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import {
  reportCatalogDrift,
  type CatalogDrift,
} from '../../src/core/state/catalogDrift';
import { uiState } from '../../src/services/ui/uiState.svelte';
import {
  closeAllModals,
  closeConfirm,
  modalState,
  showConfirm,
  showNotice,
} from '../../src/svelte/modals/modalState.svelte';

const drift = (label: string, scheduleName = 'Plan'): CatalogDrift => ({
  kind: 'course',
  scheduleId: 's1',
  scheduleName,
  label,
});

/** One page load's report: what the student is shown, or null. */
function load(...found: CatalogDrift[]): string | null {
  modalState.confirms = [];
  uiState.openModals = [];
  reportCatalogDrift(found);
  return uiState.openModals.includes('confirm')
    ? modalState.confirms[0].message
    : null;
}

beforeEach(() => localStorage.clear());

it('tells of a change once, even after the schedule is renamed', () => {
  expect(load(drift('CS3733'))).toContain('CS3733');
  closeConfirm(modalState.confirms[0]);
  expect(load(drift('CS3733'))).toBeNull();
  expect(load(drift('CS3733', 'Renamed'))).toBeNull();
});

it('tells of it again when the page was left with the notice still open', () => {
  load(drift('CS3733'));
  expect(load(drift('CS3733'))).toContain('CS3733');
});

it('tells only what is new', () => {
  load(drift('CS3733'));
  closeConfirm(modalState.confirms[0]);
  const message = load(drift('CS3733'), drift('MA2051'));
  expect(message).toContain('MA2051');
  expect(message).not.toContain('CS3733');
});

it('tells of a change that went away and came back', () => {
  load(drift('CS3733'));
  closeConfirm(modalState.confirms[0]);
  expect(load()).toBeNull();
  expect(load(drift('CS3733'))).toContain('CS3733');
});

it('names every change, however many, as none is told twice', () => {
  const all = Array.from({ length: 20 }, (_, i) => drift(`CS10${i + 10}`));
  const message = load(...all);
  for (const { label } of all) expect(message).toContain(label);
});

it('keeps a notice, and those behind it, through a close of every dialog', () => {
  load(drift('CS3733'));
  showNotice({ title: 'Second', message: '' });
  showConfirm({ title: 'Sure?', message: '', onConfirm: () => undefined });
  closeAllModals();
  expect(uiState.openModals).toEqual(['confirm']);
  expect(modalState.confirms.map(c => c.title)).toEqual([
    'Your saved schedules have changed',
    'Second',
  ]);
});
