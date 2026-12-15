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
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import type {
  TrackingSheet,
  TrackingSheetIndex,
  TrackingSheetIndexEntry,
} from '../../src/types/trackingSheet';
import { withAccepts } from './accepts';
import { extractPages } from './extractText';
import { INDEX_URL, parseIndexPage } from './indexPage';
import type { SheetLink } from './indexPage';
import { PARSER_VERSION, parseDocument } from './sheets';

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

function loadDepartments(): Map<string, string> {
  const data = JSON.parse(readFileSync(COURSE_DATA_PATH, 'utf-8')) as {
    departments: Array<{ abbreviation: string; name: string }>;
  };
  return new Map(data.departments.map(d => [d.abbreviation, d.name]));
}

function loadIndex(): TrackingSheetIndex | null {
  if (!existsSync(INDEX_PATH)) return null;
  return JSON.parse(readFileSync(INDEX_PATH, 'utf-8')) as TrackingSheetIndex;
}

const serialize = (value: unknown): string =>
  `${JSON.stringify(value, null, 2)}\n`;

function writeIfChanged(path: string, text: string): boolean {
  if (existsSync(path) && readFileSync(path, 'utf-8') === text) return false;
  writeFileSync(path, text);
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
  const reuse = previous !== null && previous.parserVersion === PARSER_VERSION;
  const known = new Set(!force && reuse ? previous.sheets.map(s => s.url) : []);

  console.log('Fetching the tracking sheet list...');
  const html = await (await fetchWithRetry(INDEX_URL)).text();
  const links = parseIndexPage(html);
  if (links.length === 0) {
    throw new Error('No tracking sheet links found; the page layout changed');
  }
  const todo = links.filter(l => !known.has(l.url));
  console.log(`${links.length} sheets listed, ${todo.length} to download`);

  const entries = new Map<string, TrackingSheetIndexEntry>(
    (previous?.sheets ?? []).map(e => [e.id, e]),
  );
  const sheets = new Map<string, TrackingSheet>();
  for (const e of previous?.sheets ?? []) {
    const file = join(OUTPUT_DIR, `${e.id}.json`);
    if (e.status === 'ok' && existsSync(file)) {
      sheets.set(
        e.id,
        JSON.parse(readFileSync(file, 'utf-8')) as TrackingSheet,
      );
    }
  }
  const before = new Map(
    [...sheets].map(([id, sheet]) => [id, serialize(sheet)]),
  );
  const failures: string[] = [];

  const drop = (link: SheetLink): void => {
    for (const [id, e] of entries) {
      if (e.program === link.program && e.classYear === link.classYear) {
        entries.delete(id);
        sheets.delete(id);
      }
    }
  };

  for (const [i, link] of todo.entries()) {
    const label = `${link.program} ${link.classYear}`;
    if (!/\.pdf$/i.test(new URL(link.url).pathname)) {
      drop(link);
      const id = `${label}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      entries.set(id, {
        id,
        program: link.program,
        concentration: null,
        classYear: link.classYear,
        url: link.url,
        page: 1,
        status: 'unparsed',
        reason: 'not a PDF',
      });
      continue;
    }
    try {
      if (i > 0) await Bun.sleep(DELAY_MS);
      const bytes = new Uint8Array(
        await (await fetchWithRetry(link.url)).arrayBuffer(),
      );
      const parsed = parseDocument(await extractPages(bytes), link);
      drop(link);
      for (const p of parsed) {
        const entry: TrackingSheetIndexEntry = {
          id: p.id,
          program: p.program,
          concentration: p.concentration,
          classYear: p.classYear,
          url: p.url,
          page: p.page,
          status: p.sheet ? 'ok' : 'unparsed',
        };
        if (p.reason) entry.reason = p.reason;
        if (p.warnings) entry.warnings = p.warnings;
        entries.set(p.id, entry);
        if (p.sheet) sheets.set(p.id, withAccepts(p.sheet, departments));
      }
    } catch (error) {
      // The old sheet stays; the next run tries this URL again.
      failures.push(
        `${label}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const index: TrackingSheetIndex = {
    parserVersion: PARSER_VERSION,
    sheets: [...entries.values()].sort(entryOrder),
  };

  mkdirSync(OUTPUT_DIR, { recursive: true });
  const counts = { new: 0, updated: 0, unchanged: 0 };
  for (const [id, sheet] of sheets) {
    const text = serialize(sheet);
    const old = before.get(id);
    if (old === undefined) counts.new++;
    else if (old !== text) counts.updated++;
    else counts.unchanged++;
    writeIfChanged(join(OUTPUT_DIR, `${id}.json`), text);
  }
  for (const file of readdirSync(OUTPUT_DIR)) {
    if (file === 'index.json' || !file.endsWith('.json')) continue;
    if (!sheets.has(file.slice(0, -5))) unlinkSync(join(OUTPUT_DIR, file));
  }
  writeIfChanged(INDEX_PATH, serialize(index));

  const unparsed = index.sheets.filter(s => s.status === 'unparsed');
  const warned = index.sheets.filter(s => s.warnings?.length);
  const lines = [
    `Tracking sheets: ${counts.new} new, ${counts.updated} updated, ${counts.unchanged} unchanged, ${unparsed.length} unparsed`,
    ...unparsed.map(s => `  unparsed ${s.id}: ${s.reason} (${s.url})`),
    ...(warned.length > 0
      ? [`${warned.length} sheets disagree with themselves; see index.json`]
      : []),
    ...failures.map(f => `  download failed ${f}`),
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
