import { describe, it, expect } from 'vitest';
import { groupRail } from '../../src/services/degree/sheet/railGroups';
import type { SheetFill } from '../../src/services/degree/sheet/fillSheet';
import type { SheetEntry } from '../../src/services/degree/sheet/sheetEntries';

const item = (
  key: string,
  source: SheetEntry['source'],
  reason: SheetFill['rail'][number]['reason'],
) =>
  ({
    entry: { key, source } as SheetEntry,
    reason,
  }) satisfies SheetFill['rail'][number];

describe('groupRail', () => {
  it('orders the groups and drops the empty ones', () => {
    const groups = groupRail([
      item('wd:a', 'completed', 'not_counted'),
      item('sc:b', 'schedule', 'schedule'),
      item('wd:c', 'completed', 'pinned'),
      item('wd:d', 'completed', 'no_slot'),
      item('sc:e', 'schedule', 'schedule'),
    ]);
    expect(groups.map(g => g.id)).toEqual([
      'schedule',
      'no_slot',
      'pinned',
      'not_counted',
    ]);
    expect(groups[0].items.map(i => i.entry.key)).toEqual(['sc:b', 'sc:e']);
  });

  it('keeps a scheduled course in its own group even when pinned to the rail', () => {
    const groups = groupRail([item('sc:a', 'schedule', 'pinned')]);
    expect(groups.map(g => g.id)).toEqual(['schedule']);
  });

  it('keeps a named group even when it has no items, in its usual place', () => {
    expect(groupRail([], 'pinned').map(g => [g.id, g.items])).toEqual([
      ['pinned', []],
    ]);
    const groups = groupRail(
      [
        item('wd:a', 'completed', 'not_counted'),
        item('sc:b', 'schedule', 'schedule'),
      ],
      'pinned',
    );
    expect(groups.map(g => g.id)).toEqual([
      'schedule',
      'pinned',
      'not_counted',
    ]);
    expect(groups[1].items).toEqual([]);
  });

  it('is empty for an empty rail', () => {
    expect(groupRail([])).toEqual([]);
  });
});
