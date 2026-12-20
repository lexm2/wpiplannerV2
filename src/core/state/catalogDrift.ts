import { showNotice } from '../../svelte/modals/modalState.svelte';
import { logger } from '../../utils/logger';
import { STORAGE_KEYS } from '../../utils/storageKeys';

/** A saved piece of a schedule that no longer matches the catalog. */
export interface CatalogDrift {
  kind: 'section' | 'course';
  scheduleId: string;
  scheduleName: string;
  label: string;
}

// By id: renaming a schedule is not news about its courses.
const keyOf = (d: CatalogDrift) => `${d.scheduleId}|${d.kind}|${d.label}`;

function readTold(): Set<unknown> {
  try {
    const told: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.CATALOG_DRIFT_TOLD) ?? '[]',
    );
    return new Set(Array.isArray(told) ? told : []);
  } catch (error) {
    logger.warn('Could not read which catalog changes were shown', error);
    return new Set();
  }
}

function writeTold(drift: CatalogDrift[]): void {
  try {
    localStorage.setItem(
      STORAGE_KEYS.CATALOG_DRIFT_TOLD,
      JSON.stringify(drift.map(keyOf)),
    );
  } catch (error) {
    logger.warn('Could not save which catalog changes were shown', error);
  }
}

/**
 * Tells the student which saved sections vanished from the catalog and which
 * saved courses are from an older catalog year: a section silently dropped
 * looks like a lost schedule. Each is told once, so `drift` has to be all
 * there is: what it no longer holds is forgotten, and is news if it returns.
 */
export function reportCatalogDrift(drift: CatalogDrift[]): void {
  const told = readTold();
  const news = drift.filter(d => !told.has(keyOf(d)));
  if (news.length === 0) {
    if (told.size > drift.length) writeTold(drift);
    return;
  }

  const lines: string[] = [];
  const missing = news.filter(d => d.kind === 'section');
  const stale = news.filter(d => d.kind === 'course');
  if (missing.length > 0) {
    lines.push('These saved sections are no longer offered:');
    lines.push(...missing.map(d => `${d.scheduleName}: ${d.label}`));
  }
  if (stale.length > 0) {
    lines.push(
      'These saved courses are not in the current catalog, so their times and seats may be out of date. Add the current version from the course list to replace each:',
    );
    lines.push(...stale.map(d => `${d.scheduleName}: ${d.label}`));
  }
  const shown = lines.slice(0, 14);
  if (lines.length > shown.length) {
    shown.push(`...and ${lines.length - shown.length} more`);
  }
  showNotice({
    title: 'Your saved schedules have changed',
    message: shown.join('\n'),
    onClose: () => writeTold(drift),
  });
}
