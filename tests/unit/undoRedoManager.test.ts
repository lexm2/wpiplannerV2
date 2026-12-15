import { describe, it, expect } from 'vitest';
import { UndoRedoManager } from '../../src/core/state/UndoRedoManager';
import type { Schedule } from '../../src/types/schedule';

const bookmarks: string[] = [];

function schedules(...names: string[]): Schedule[] {
  return names.map(name => ({
    id: name,
    name,
    selectedCourses: [],
    generatedSchedules: [],
  }));
}

describe('UndoRedoManager', () => {
  it('does not record a snapshot identical to the current one', () => {
    // One user action can reach save() twice (e.g. ProfileStateManager saves
    // and ScheduleManagementService autosaves). The second save must not cost
    // the user an extra Undo press.
    const m = new UndoRedoManager();
    m.captureSnapshot('a', schedules('a'), bookmarks);
    m.captureSnapshot('a', schedules('a', 'b'), bookmarks);
    m.captureSnapshot('a', schedules('a', 'b'), bookmarks);

    const back = m.undo();
    expect(back!.schedules.map(s => s.id)).toEqual(['a']);
    expect(m.canUndo()).toBe(false);
  });

  it('keeps redo history when a duplicate snapshot arrives', () => {
    const m = new UndoRedoManager();
    m.captureSnapshot('a', schedules('a'), bookmarks);
    m.captureSnapshot('a', schedules('a', 'b'), bookmarks);
    m.undo();
    // undo() restores and saves the restored state again.
    m.captureSnapshot('a', schedules('a'), bookmarks);

    expect(m.canRedo()).toBe(true);
  });

  it('still records a real change', () => {
    const m = new UndoRedoManager();
    m.captureSnapshot('a', schedules('a'), bookmarks);
    m.captureSnapshot('b', schedules('a'), bookmarks);
    expect(m.canUndo()).toBe(true);
  });

  it('makes the baseline the start of history, dropping boot housekeeping', () => {
    const m = new UndoRedoManager();
    m.captureSnapshot('a', schedules('a'), bookmarks);
    m.captureSnapshot('a', schedules('a', 'b'), bookmarks);
    m.captureBaseline('a', schedules('a', 'b'), bookmarks);
    expect(m.canUndo()).toBe(false);

    m.captureSnapshot('a', schedules('a', 'b', 'c'), bookmarks);
    expect(m.undo()!.schedules.map(s => s.id)).toEqual(['a', 'b']);
  });

  it('returns a fresh copy of the entry, with Sets revived', () => {
    const m = new UndoRedoManager();
    const withLock = schedules('a');
    withLock[0].selectedCourses = [
      {
        course: { id: 'CS1101' },
        selected: {},
        isRequired: false,
        lockedSections: new Set(['123']),
      } as unknown as Schedule['selectedCourses'][number],
    ];
    m.captureSnapshot('a', withLock, bookmarks);
    m.captureSnapshot('a', schedules('a'), bookmarks);

    const back = m.undo()!;
    const locked = back.schedules.find(s => s.id === 'a')!.selectedCourses[0]
      .lockedSections;
    expect(locked).toBeInstanceOf(Set);
    expect([...locked]).toEqual(['123']);
    // Mutating what undo() handed out cannot corrupt the history.
    back.schedules.find(s => s.id === 'a')!.name = 'changed';
    m.redo();
    expect(m.undo()!.schedules.find(s => s.id === 'a')!.name).toBe('a');
  });

  it('hands back the live object for a schedule the step left unchanged', () => {
    const m = new UndoRedoManager();
    const before = schedules('a', 'b');
    m.captureSnapshot('a', before, bookmarks);
    const after = [before[0], { ...before[1], name: 'renamed' }];
    m.captureSnapshot('a', after, bookmarks);

    const back = m.undo(after)!;
    expect(back.schedules[0]).toBe(after[0]);
    expect(back.schedules[1]).not.toBe(after[1]);
    expect(back.schedules[1].name).toBe('b');
  });

  it('re-serializes a schedule after forget()', () => {
    const m = new UndoRedoManager();
    const map = schedules('a');
    m.captureSnapshot('a', map, bookmarks);
    const a = map[0];
    a.name = 'edited in place';
    // Same object: its cached JSON still says the old name.
    m.captureSnapshot('a', map, bookmarks);
    expect(m.canUndo()).toBe(false);

    m.forget(a);
    m.captureSnapshot('a', map, bookmarks);
    expect(m.canUndo()).toBe(true);
  });
});
