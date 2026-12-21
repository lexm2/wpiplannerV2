/**
 * ProfileStateManager against a fake storage manager: save() rewrites only the
 * schedules whose object changed since their last successful write, and a
 * saved selection resolves against the catalog without complaint.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ProfileStateManager } from '../../src/core/state/ProfileStateManager';
import { uiState } from '../../src/services/ui/uiState.svelte';
import { appState } from '../../src/core/state/appState.svelte';
import type { Course, Department } from '../../src/types/types';
import {
  closeConfirm,
  modalState,
} from '../../src/svelte/modals/modalState.svelte';
import { fakeStorage, makeProfileStateManager } from './profileStateFixtures';

async function settled(psm: ProfileStateManager): Promise<void> {
  await vi.waitFor(() => expect(psm.hasPendingSaves()).toBe(false));
}

beforeEach(() => {
  appState.schedules = [];
  appState.activeScheduleId = null;
});

/** Reads every open notice, so none is left for the next test. */
const closeAll = () => [...modalState.confirms].forEach(closeConfirm);

describe('ProfileStateManager save', () => {
  it('rewrites only the schedule that changed', async () => {
    const { storage, writes } = fakeStorage();
    const psm = makeProfileStateManager(storage);
    const a = psm.createSchedule('A');
    await settled(psm);
    psm.createSchedule('B');
    await settled(psm);
    writes.length = 0;

    psm.renameSchedule(a.id, 'A2');
    await settled(psm);
    expect(writes).toEqual([a.id]);
  });

  it('writes a burst of edits to one schedule at most twice, ending on the latest', async () => {
    const { storage, writes, savedNames } = fakeStorage();
    const psm = makeProfileStateManager(storage);
    const a = psm.createSchedule('A');
    await settled(psm);
    writes.length = 0;
    savedNames.length = 0;

    for (let i = 1; i <= 25; i++) psm.renameSchedule(a.id, `A${i}`);
    expect(psm.hasPendingSaves()).toBe(true);
    await settled(psm);

    expect(writes.length).toBeLessThanOrEqual(2);
    expect(savedNames.at(-1)).toBe('A25');
  });

  it('retries a schedule whose write failed', async () => {
    const { storage, writes, failNextWrite } = fakeStorage();
    const psm = makeProfileStateManager(storage);
    failNextWrite();
    const a = psm.createSchedule('A');
    await settled(psm);
    writes.length = 0;

    psm.save();
    await settled(psm);
    expect(writes).toEqual([a.id]);
  });

  it('writes a deleted-then-restored schedule again', async () => {
    const { storage, writes } = fakeStorage();
    const psm = makeProfileStateManager(storage);
    psm.createSchedule('A');
    const b = psm.createSchedule('B');
    await settled(psm);

    const restored = appState.schedules.find(s => s.id === b.id)!;
    psm.deleteSchedule(b.id);
    await settled(psm);
    writes.length = 0;

    // Same object back in state, as nothing in the app does but the check
    // must not rely on that.
    appState.schedules = [...appState.schedules, restored];
    psm.save();
    await settled(psm);
    expect(writes).toEqual([b.id]);
  });
});

describe('ProfileStateManager undo with another tab open', () => {
  it("never undoes another tab's change", async () => {
    const { storage, deleted, saveElsewhere } = fakeStorage();
    const psm = makeProfileStateManager(storage);
    const mine = psm.createSchedule('Mine');
    psm.seedUndoBaseline();
    psm.renameSchedule(mine.id, 'Renamed');
    expect(psm.canUndo()).toBe(true);

    saveElsewhere({ ...mine, id: 'theirs', name: 'Theirs' });
    await vi.waitFor(() => expect(psm.getAllSchedules()).toHaveLength(2));
    await settled(psm);

    await psm.undo();
    await settled(psm);
    expect(psm.getAllSchedules().map(s => s.name)).toEqual([
      'Renamed',
      'Theirs',
    ]);
    expect(deleted).toEqual([]);

    // This tab's later edits undo as before, and leave the other's alone.
    psm.renameSchedule(mine.id, 'Again');
    await psm.undo();
    expect(psm.getAllSchedules().map(s => s.name)).toEqual([
      'Renamed',
      'Theirs',
    ]);
  });
});

describe('ProfileStateManager edits while another tab writes', () => {
  it('says so when an edit lands while the other copy is being read', async () => {
    const { storage, saveElsewhere } = fakeStorage();
    const psm = makeProfileStateManager(storage);
    const mine = psm.createSchedule('Mine');
    await settled(psm);

    saveElsewhere({ ...mine, name: 'Theirs' });
    psm.renameSchedule(mine.id, 'Edited');
    await settled(psm);

    expect(psm.getAllSchedules().map(s => s.name)).toEqual(['Theirs']);
    expect(modalState.confirms.map(c => c.title)).toEqual([
      'Schedule changed in another tab',
    ]);
    closeAll();
  });

  it('stops after a failed conflict read and retries on the next save', async () => {
    const { storage, saveElsewhere, writes } = fakeStorage();
    const psm = makeProfileStateManager(storage);
    const mine = psm.createSchedule('Mine');
    await settled(psm);
    writes.length = 0;
    uiState.appError = null;
    saveElsewhere({ ...mine, name: 'Newer' });
    vi.spyOn(storage, 'loadSchedule').mockResolvedValueOnce({
      valid: false,
      data: null,
      error: 'read failed',
      accept: vi.fn(),
    });
    psm.renameSchedule(mine.id, 'Edited');
    await settled(psm);
    expect(writes).toEqual([mine.id]);
    expect(psm.getAllSchedules()[0].name).toBe('Edited');
    expect(uiState.appError).toMatchObject({
      message: expect.stringContaining('could not be saved'),
    });
    uiState.appError = null;
    psm.save();
    await settled(psm);
    expect(psm.getAllSchedules()[0].name).toBe('Newer');
    closeAll();
  });

  it('keeps the undo history when only the theme changed there', () => {
    const { storage, savePreferencesElsewhere } = fakeStorage();
    const psm = makeProfileStateManager(storage);
    const mine = psm.createSchedule('Mine');
    psm.seedUndoBaseline();
    psm.renameSchedule(mine.id, 'Renamed');

    const { bookmarkedCourseIds } = psm.getPreferences();
    savePreferencesElsewhere({ theme: 'wpi-light', bookmarkedCourseIds });
    expect(psm.getPreferences().theme).toBe('wpi-light');
    expect(psm.canUndo()).toBe(true);

    savePreferencesElsewhere({
      theme: 'wpi-light',
      bookmarkedCourseIds: ['CS-2102-2026'],
    });
    expect(psm.canUndo()).toBe(false);
  });
});

describe('ProfileStateManager catalog resolution', () => {
  afterEach(() => vi.restoreAllMocks());

  it('logs no error when a saved semester (F) section is resolved again', () => {
    const lecture = { crn: 5201, number: 'F01', computedTerm: 'F' };
    const course = {
      id: 'HI-1100-2026',
      departmentAbbr: 'HI',
      number: '1100',
      lectures: [
        { section: lecture, compatibleDiscussions: [], compatibleLabs: [] },
      ],
    } as unknown as Course;
    const psm = makeProfileStateManager(fakeStorage().storage);
    psm.setActiveSchedule(psm.createSchedule('A').id);
    psm.selectCourse(course);
    psm.setSelectedSection(course, lecture.number);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    psm.setCourseData([
      { abbreviation: 'HI', courses: [course] },
    ] as unknown as Department[]);

    expect(logged).not.toHaveBeenCalled();
    expect(psm.getSelectedCourse(course)?.selected.lecture?.crn).toBe(5201);
  });
});

it('keeps a pending bookmark and a remote theme during a schedule save', async () => {
  const store = fakeStorage();
  appState.preferences = { theme: 'wpi-dark', bookmarkedCourseIds: [] };
  const psm = makeProfileStateManager(store.storage);
  psm.createSchedule('Mine');
  psm.bookmarkCourse('CS-1101-2026');
  store.savePreferencesElsewhere({
    theme: 'wpi-light',
    bookmarkedCourseIds: [],
  });
  await settled(psm);
  const expected = {
    theme: 'wpi-light',
    bookmarkedCourseIds: ['CS-1101-2026'],
  };
  expect(psm.getPreferences()).toEqual(expected);
  expect(store.storedPreferences).toEqual(expected);
});

it('merges preferences saved before their storage event arrives', async () => {
  const store = fakeStorage();
  appState.preferences = { theme: 'wpi-dark', bookmarkedCourseIds: ['old'] };
  const psm = makeProfileStateManager(store.storage);
  store.savePreferencesElsewhere(
    { theme: 'wpi-light', bookmarkedCourseIds: ['old', 'theirs'] },
    false,
  );
  psm.unbookmarkCourse('old');
  psm.bookmarkCourse('mine');
  await settled(psm);
  const expected = {
    theme: 'wpi-light',
    bookmarkedCourseIds: ['theirs', 'mine'],
  };
  expect(psm.getPreferences()).toEqual(expected);
  expect(store.storedPreferences).toEqual(expected);
});
