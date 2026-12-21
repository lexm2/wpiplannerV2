#!/usr/bin/env bun

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from 'fs';
import { createHash } from 'crypto';
import { dirname, join, parse } from 'path';
import { fileURLToPath } from 'url';
import type {
  TrackingSheetIndex,
  TrackingSheetIndexEntry,
} from '../../src/types/trackingSheet';
import { departmentNames, type DepartmentNames } from './accepts';
import { extractPages } from './extractPages';
import { INDEX_URL, parseIndexPage } from './indexPage';
import { READER_VERSION, problemEntry, readDocument } from './sheets';
import { slimPdf } from './slimPdf';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const OUTPUT_DIR = join(ROOT, 'public', 'tracking-sheets');
const INDEX_PATH = join(OUTPUT_DIR, 'index.json');
const COURSE_DATA_PATH = join(ROOT, 'public', 'course-data-constructed.json');

/** WPI's site is shared with students; one request at a time, with a pause. */
const DELAY_MS = 500;
const MAX_RETRIES = 3;

class PermanentHttpError extends Error {}

async function fetchWithRetry(url: string): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (response.ok) return response;
      const message = `HTTP ${response.status}: ${response.statusText}`;
      const retryable =
        response.status >= 500 ||
        response.status === 408 ||
        response.status === 429;
      throw retryable ? new Error(message) : new PermanentHttpError(message);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (attempt >= MAX_RETRIES || error instanceof PermanentHttpError) {
        throw new Error(`${url}: ${message}`, { cause: error });
      }
      await Bun.sleep(Math.min(1000 * 2 ** (attempt - 1), 5000));
    }
  }
}

function loadDepartments(): DepartmentNames {
  const data = JSON.parse(readFileSync(COURSE_DATA_PATH, 'utf-8')) as {
    departments: Array<{ abbreviation: string; name: string }>;
  };
  return departmentNames(
    new Map(data.departments.map(d => [d.abbreviation, d.name])),
  );
}

function loadIndex(): TrackingSheetIndex | null {
  if (!existsSync(INDEX_PATH)) return null;
  return JSON.parse(readFileSync(INDEX_PATH, 'utf-8')) as TrackingSheetIndex;
}

function writeIfChanged(path: string, data: string | Uint8Array): boolean {
  const bytes = Buffer.from(data);
  if (existsSync(path) && readFileSync(path).equals(bytes)) return false;
  writeFileSync(path, bytes);
  return true;
}

const entryOrder = (
  a: TrackingSheetIndexEntry,
  b: TrackingSheetIndexEntry,
): number =>
  a.program.localeCompare(b.program) ||
  a.classYear - b.classYear ||
  (a.concentration ?? '').localeCompare(b.concentration ?? '') ||
  a.page - b.page ||
  a.id.localeCompare(b.id);

async function main(): Promise<void> {
  const force = process.argv.includes('--all');
  const departments = loadDepartments();
  const previous = loadIndex();
  const reuse = previous !== null && previous.version === READER_VERSION;
  const known = new Set(!force && reuse ? previous.sheets.map(s => s.url) : []);

  console.log('Fetching the tracking sheet list...');
  const html = await (await fetchWithRetry(INDEX_URL)).text();
  const links = parseIndexPage(html);
  if (links.length === 0) {
    throw new Error('No tracking sheet links found; the page layout changed');
  }
  const todo = links.filter(l => !known.has(l.url));
  console.log(`${links.length} sheets listed, ${todo.length} to download`);

  mkdirSync(OUTPUT_DIR, { recursive: true });
  // A sheet kept from a file of another version could not be read by the app.
  const entries = new Map<string, TrackingSheetIndexEntry>(
    (reuse ? previous.sheets : []).map(e => [e.id, e]),
  );
  const failures: string[] = [];
  let changed = 0;

  for (const [i, link] of todo.entries()) {
    const drop = (): void => {
      for (const [id, e] of entries) {
        if (e.program === link.program && e.classYear === link.classYear)
          entries.delete(id);
      }
    };
    if (!/\.pdf$/i.test(new URL(link.url).pathname)) {
      drop();
      const entry = problemEntry(link, 'not a PDF');
      entries.set(entry.id, entry);
      continue;
    }
    try {
      if (i > 0) await Bun.sleep(DELAY_MS);
      const bytes = new Uint8Array(
        await (await fetchWithRetry(link.url)).arrayBuffer(),
      );
      // pdfjs takes over the buffer it is given.
      const read = readDocument(
        await extractPages(bytes.slice()),
        link,
        departments,
      );
      const files = await Promise.all(
        read.map(async ({ entry, sheet }) => ({
          entry,
          sheet,
          pdf: sheet ? await slimPdf(bytes, entry.page) : null,
        })),
      );
      drop();
      for (const { entry, sheet, pdf } of files) {
        entries.set(entry.id, entry);
        if (!sheet || !pdf) continue;
        const { id, ...boxes } = sheet;
        const version = createHash('sha256').update(pdf).digest('hex');
        const json = JSON.stringify({ id, pdf: version.slice(0, 8), ...boxes });
        const wrote = [
          writeIfChanged(join(OUTPUT_DIR, `${id}.pdf`), pdf),
          writeIfChanged(join(OUTPUT_DIR, `${id}.json`), `${json}\n`),
        ];
        if (wrote.includes(true)) changed++;
      }
    } catch (error) {
      // The old sheet stays; the next run tries this URL again.
      failures.push(
        `${link.program} ${link.classYear}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const index: TrackingSheetIndex = {
    version: READER_VERSION,
    sheets: [...entries.values()].sort(entryOrder),
  };
  const published = new Set(
    index.sheets.filter(s => !s.problem).map(s => s.id),
  );
  for (const file of readdirSync(OUTPUT_DIR)) {
    const { name, ext } = parse(file);
    if (file !== 'index.json' && ext && !published.has(name))
      unlinkSync(join(OUTPUT_DIR, file));
  }
  writeIfChanged(INDEX_PATH, `${JSON.stringify(index, null, 2)}\n`);

  const problems = index.sheets.filter(s => s.problem);
  const lines = [
    `Tracking sheets: ${published.size} published, ${changed} new or changed, ${problems.length} not usable`,
    ...problems.map(s => `  not usable ${s.id}: ${s.problem} (${s.url})`),
    ...failures.map(f => `  failed ${f}`),
  ];
  console.log(lines.join('\n'));

  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) {
    appendFileSync(
      summaryFile,
      `### Tracking sheets\n\n\`\`\`\n${lines.join('\n')}\n\`\`\`\n`,
    );
  }
}

await main();
