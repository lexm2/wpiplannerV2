import { vi } from 'vitest';
import { ProfileStateManager } from '../../src/core/state/ProfileStateManager';
import type {
  RemoteChange,
  TransactionalStorageManager,
} from '../../src/core/storage/TransactionalStorageManager';
import type { Schedule, SchedulePreferences } from '../../src/types/schedule';

const ok = { success: true };

/** A storage manager that records its writes and can fail the next one. */
export function fakeStorage() {
  const writes: string[] = [];
  const savedNames: string[] = [];
  const deleted: string[] = [];
  const stored = new Map<string, Schedule>();
  // Which of another tab's copies this tab has taken in.
  const seen = new Map<string, Schedule | undefined>();
  let storedPreferences: SchedulePreferences | null = null;
  let notify: (change: RemoteChange) => void = () => undefined;
  let failNext = false;
  const storage = {
    saveSchedule: vi.fn((s: Schedule) => {
      writes.push(s.id);
      savedNames.push(s.name);
      if (failNext) {
        failNext = false;
        return Promise.resolve({ ...ok, success: false, error: new Error() });
      }
      if (seen.get(s.id) !== stored.get(s.id)) {
        return Promise.resolve({ success: false, conflict: 'newer' });
      }
      // Resolves a tick later, as a real write does, so saves overlap it.
      return new Promise(resolve => setTimeout(() => resolve(ok), 0));
    }),
    deleteSchedule: vi.fn((id: string) => {
      deleted.push(id);
      return Promise.resolve(ok);
    }),
    loadSchedule: vi.fn((id: string) =>
      Promise.resolve({
        valid: true,
        data: stored.get(id) ?? null,
        accept: () => seen.set(id, stored.get(id)),
      }),
    ),
    loadPreferences: vi.fn(() => ({ valid: true, data: storedPreferences })),
    saveActiveScheduleId: vi.fn(() => ok),
    savePreferences: vi.fn((preferences: SchedulePreferences) => {
      storedPreferences = preferences;
      return ok;
    }),
    clearAllDataComplete: vi.fn(() => Promise.resolve(ok)),
    subscribe: vi.fn((listener: typeof notify) => {
      notify = listener;
      return () => undefined;
    }),
  };
  return {
    storage: storage as unknown as TransactionalStorageManager,
    get storedPreferences() {
      return storedPreferences;
    },
    writes,
    savedNames,
    deleted,
    /** Another tab saves `schedule`. */
    saveElsewhere: (schedule: Schedule) => {
      stored.set(schedule.id, schedule);
      notify({ type: 'schedule', id: schedule.id });
    },
    /** Another tab saves its preferences. */
    savePreferencesElsewhere: (
      preferences: SchedulePreferences,
      notifyNow = true,
    ) => {
      storedPreferences = preferences;
      if (notifyNow) notify({ type: 'preferences' });
    },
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
