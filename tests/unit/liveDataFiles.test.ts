import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The scheduled course-data refresh runs `bun run test:deploy`, which leaves
// out every *RealData.test.ts: those read the freshly fetched catalog, so a
// course WPI drops would stop a deploy with no code change. This fails a file
// that reads public/ or data/ under any other name, which would be gated again.
describe('tests that read the live catalog', () => {
  it('are named *RealData.test.ts, so the deploy gate leaves them out', () => {
    const reachesLiveData = /\.\.\/(public|data)['"/]/;
    const offenders = readdirSync(import.meta.dirname)
      .filter(name => /\.ts$/.test(name) && !/RealData\.test\.ts$/.test(name))
      .filter(name =>
        reachesLiveData.test(
          readFileSync(join(import.meta.dirname, name), 'utf-8'),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
