/**
 * Which sheet the Degree page shows, from the student's choice, their Workday
 * record and the published index. Pure: the page's state derives from it.
 */
import type { StudentRecord } from '../../../types/degree';
import { WORKDAY_SHEET_ID } from '../../../types/degree';
import type {
  TrackingSheetIndex,
  TrackingSheetIndexEntry,
} from '../../../types/trackingSheet';
import { classYearFromRecord, matchSheets } from './sheetSelection';

type NoMatch = Extract<
  ReturnType<typeof matchSheets>,
  { kind: 'none' }
>['reason'];

export type SheetChoice =
  /** Nothing to show yet: no record and no chosen sheet. */
  | { kind: 'none' }
  /** The automatic choice needs the index, which has not arrived. */
  | { kind: 'waiting' }
  /** A published sheet, to be loaded by id. */
  | { kind: 'sheet'; id: string; chosen: boolean }
  /** The sheet built from the Workday export. */
  | {
      kind: 'workday';
      /** Why the student is on it. */
      why:
        | { kind: 'chosen' }
        | { kind: 'choices'; entries: TrackingSheetIndexEntry[] }
        | {
            kind: 'unmatched';
            reason: NoMatch;
            availableYears: number[];
            unreadable: TrackingSheetIndexEntry | null;
          };
    };

export function chooseSheet(
  sheetId: string | null,
  record: StudentRecord | null,
  index: TrackingSheetIndex | null,
): SheetChoice {
  if (sheetId === WORKDAY_SHEET_ID && record)
    return { kind: 'workday', why: { kind: 'chosen' } };

  if (sheetId && sheetId !== WORKDAY_SHEET_ID) {
    // A sheet that left the index (a weekly refresh drops one) falls back to
    // the automatic choice rather than a fetch that can only fail.
    const known = index?.sheets.some(
      s => s.id === sheetId && s.status === 'ok',
    );
    if (!index || known) return { kind: 'sheet', id: sheetId, chosen: true };
  }

  if (!record) return { kind: 'none' };
  if (!index) return { kind: 'waiting' };

  const match = matchSheets(index, record.major, classYearFromRecord(record));
  if (match.kind === 'one')
    return { kind: 'sheet', id: match.entry.id, chosen: false };
  if (match.kind === 'choices')
    return {
      kind: 'workday',
      why: { kind: 'choices', entries: match.entries },
    };
  return {
    kind: 'workday',
    why: {
      kind: 'unmatched',
      reason: match.reason,
      availableYears: match.availableYears,
      unreadable: match.unreadable,
    },
  };
}
