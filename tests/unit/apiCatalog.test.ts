/**
 * Catalog loading and reloading from disk (src/api/catalog.ts), and the
 * departments it lists.
 */
import { describe, expect, it } from 'vitest';
import { utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { CatalogSource } from '../../src/api/catalog';
import {
  BASE,
  BEFORE_A,
  call,
  callOn,
  catalogJson,
  endpoints,
  fixtureDirs,
  write,
} from './courseApiFixture';

describe('catalog', () => {
  it('lists departments, and explains an empty year', async () => {
    expect((await call('/departments?year=2027')).body.departments).toEqual([
      { abbr: 'DS', name: 'Data Science', courseCount: 1 },
      { abbr: 'MA', name: 'Mathematical Sciences', courseCount: 1 },
    ]);
    const none = await call('/departments?year=2030');
    expect(none.status).toBe(422);
    expect(none.body.error).toContain('not published yet');
  });

  it('reloads when the catalog file changes, serving the old data meanwhile', async () => {
    const { dir, dataDir } = fixtureDirs();
    const source = new CatalogSource({
      dataDir,
      publicDir: dir,
      checkIntervalMs: 0,
    });
    const first = await source.get();

    const file = join(dataDir, 'course-data-constructed.json');
    await write(dataDir, 'course-data-constructed.json', catalogJson(' (new)'));
    const later = new Date(Date.now() + 60_000);
    await utimes(file, later, later);

    // The check that spots the change still answers with the old catalog.
    expect(await source.get()).toBe(first);
    let second = first;
    for (let i = 0; i < 100 && second === first; i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
      second = await source.get();
    }
    expect(second).not.toBe(first);
    expect(second.courses.find(c => c.id === 'MA-1021-2026')?.name).toBe(
      'Calculus I (new)',
    );
    await write(dataDir, 'course-data-constructed.json', catalogJson());
  });

  it('answers 404 for unknown routes and ignores paths outside the API', async () => {
    const { api } = endpoints(BEFORE_A);
    expect((await callOn(api, '/nope')).status).toBe(404);
    expect(
      await api(new Request(`http://localhost${BASE}/index.html`)),
    ).toBeNull();
  });
});
