#!/usr/bin/env bun

// Dev-only: lists where the parsed sheets' department sets disagree with the
// older LLM extraction. The extraction is a cross-check, not ground truth.
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type {
  SheetSection,
  SheetSlot,
  TrackingSheet,
  TrackingSheetIndex,
} from '../../src/types/trackingSheet';

interface Bucket {
  sheetHeader: string;
  validDepartments: string[];
}
interface Extraction {
  major: string;
  classYear: number;
  buckets: Bucket[];
}

const ROOT = join(import.meta.dirname, '..', '..');
const sheetDir = join(ROOT, 'public', 'tracking-sheets');
const extractions = JSON.parse(
  readFileSync(
    join(ROOT, 'scripts', 'degree-bucket-data', 'extractions.json'),
    'utf-8',
  ),
) as Extraction[];
const index = JSON.parse(
  readFileSync(join(sheetDir, 'index.json'), 'utf-8'),
) as TrackingSheetIndex;

const norm = (text: string): string =>
  text
    .replace(/\(.*$/, '')
    .toUpperCase()
    .replace(/[^A-Z]+/g, ' ')
    .trim();

function departmentsOf(section: SheetSection): Set<string> {
  const out = new Set(section.accepts?.departments ?? []);
  for (const code of section.accepts?.courses ?? [])
    out.add(code.split(' ')[0]);
  for (const c of section.content) {
    if (c.type !== 'slot') continue;
    const slot: SheetSlot = c;
    for (const d of slot.accepts?.departments ?? []) out.add(d);
    for (const code of slot.accepts?.courses ?? []) out.add(code.split(' ')[0]);
  }
  return out;
}

let compared = 0;
let differing = 0;
for (const ex of extractions) {
  const entries = index.sheets.filter(
    s =>
      s.status === 'ok' &&
      s.classYear === ex.classYear &&
      norm(s.program).replace(/ /g, '') === norm(ex.major).replace(/ /g, ''),
  );
  for (const entry of entries) {
    const path = join(sheetDir, `${entry.id}.json`);
    if (!existsSync(path)) continue;
    const sheet = JSON.parse(readFileSync(path, 'utf-8')) as TrackingSheet;
    for (const bucket of ex.buckets) {
      const header = norm(bucket.sheetHeader);
      const section = sheet.sections.find(s => norm(s.title) === header);
      if (!section) continue;
      compared++;
      const mine = departmentsOf(section);
      const theirs = new Set(bucket.validDepartments);
      const onlyMine = [...mine].filter(d => !theirs.has(d));
      const onlyTheirs = [...theirs].filter(d => !mine.has(d));
      if (onlyMine.length === 0 && onlyTheirs.length === 0) continue;
      differing++;
      console.log(
        `${entry.id} / ${section.title}: parser only [${onlyMine}] extraction only [${onlyTheirs}]`,
      );
    }
  }
}
console.log(`${compared} sections compared, ${differing} differ`);
