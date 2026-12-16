/**
 * ProfileStateManager's save path, against a fake storage manager: save()
 * rewrites only the schedules whose object changed since their last
 * successful write.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ProfileStateManager } from '../../src/core/state/ProfileStateManager';
import { appState } from '../../src/core/state/appState.svelte';
import { fakeStorage, makeProfileStateManager } from './profileStateFixtures';

async function settled(psm: ProfileStateManager): Promise<void> {
  await vi.waitFor(() => expect(psm.hasPendingSaves()).toBe(false));
}

beforeEach(() => {
  appState.schedules = [];
  appState.activeScheduleId = null;
});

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
