/**
 * StorageWorkerManager: what the main-thread fallback compresses reads back
 * through the loader, Sets included.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import LZString from 'lz-string';
import { StorageWorkerManager } from '../../src/workers/StorageWorkerManager';
import { setReviver } from '../../src/utils/jsonSerializer';

function freshManager(): StorageWorkerManager {
  (StorageWorkerManager as unknown as { instance: unknown }).instance = null;
  return StorageWorkerManager.getInstance();
}

afterEach(() => vi.unstubAllGlobals());

describe('StorageWorkerManager fallback', () => {
  // No Worker global, so these run on the fallback path.
  beforeEach(() => vi.stubGlobal('Worker', undefined));

  it('round-trips through the loader, Sets included', async () => {
    const m = freshManager();
    await m.initialize();
    const data = { id: 'a', locked: new Set(['1']) };
    const compressed = await m.compress(data);
    // Decoded the way IndexedDBStorageManager.loadAllSchedules reads rows.
    const parsed = JSON.parse(
      LZString.decompress(compressed),
      setReviver,
    ) as typeof data;
    expect(parsed.locked).toEqual(new Set(['1']));
  });
});
