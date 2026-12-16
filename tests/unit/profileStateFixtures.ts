import { vi } from 'vitest';
import { ProfileStateManager } from '../../src/core/state/ProfileStateManager';
import type { TransactionalStorageManager } from '../../src/core/storage/TransactionalStorageManager';
import type { Schedule } from '../../src/types/schedule';

const ok = { success: true };

/** A storage manager that records its writes and can fail the next one. */
export function fakeStorage() {
  const writes: string[] = [];
  const savedNames: string[] = [];
  let failNext = false;
  const storage = {
    saveSchedule: vi.fn((s: Schedule) => {
      writes.push(s.id);
      savedNames.push(s.name);
      if (failNext) {
        failNext = false;
        return Promise.resolve({ ...ok, success: false, error: new Error() });
      }
      // Resolves a tick later, as a real write does, so saves overlap it.
      return new Promise(resolve => setTimeout(() => resolve(ok), 0));
    }),
    deleteSchedule: vi.fn(() => Promise.resolve(ok)),
    saveActiveScheduleId: vi.fn(() => ok),
    savePreferences: vi.fn(() => ok),
    clearAllDataComplete: vi.fn(() => Promise.resolve(ok)),
    subscribe: vi.fn(() => () => undefined),
  };
  return {
    storage: storage as unknown as TransactionalStorageManager,
    writes,
    savedNames,
    failNextWrite: () => (failNext = true),
  };
}

/** A ProfileStateManager over `storage`, not the app's singleton. */
export function makeProfileStateManager(
  storage: TransactionalStorageManager,
): ProfileStateManager {
  // The constructor is private (getInstance() is the app's way in); tests
  // need its storage-manager seam.
  const Ctor = ProfileStateManager as unknown as new (
    s: TransactionalStorageManager,
  ) => ProfileStateManager;
  return new Ctor(storage);
}
