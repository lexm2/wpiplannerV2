import { autofill } from '../../src/services/degree/sheet/autofill';
import { fillSheet } from '../../src/services/degree/sheet/fillSheet';
import { buildSheetEntries } from '../../src/services/degree/sheet/sheetEntries';
import type { StudentRecord } from '../../src/types/degree';
import type { Course } from '../../src/types/types';
import type { TrackingSheet } from '../../src/types/trackingSheet';
import { catalogCourse, csSheet, scheduled } from './sheetFixtures';

type Pick = string | Course;

interface Given {
  sheet?: TrackingSheet;
  transcript?: StudentRecord;
  placements?: Record<string, string>;
  written?: Record<string, string>;
}

/** Course code -> the box autofill gives it. */
export function placesFor(
  picks: Pick[],
  given: Given = {},
): Record<string, string> {
  const { sheet = csSheet, placements = {}, written = {} } = given;
  const entries = buildSheetEntries(
    given.transcript ?? null,
    picks.map(p => {
      if (typeof p !== 'string') return scheduled(p);
      const [dept, number] = p.split(' ');
      return scheduled(catalogCourse(dept, number));
    }),
    2026,
  );
  const fill = fillSheet(sheet, entries, placements, written);
  const boxes = autofill(sheet, fill, written);
  return Object.fromEntries(
    entries.filter(e => boxes[e.key]).map(e => [e.code, boxes[e.key]]),
  );
}
