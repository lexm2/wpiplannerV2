import * as z from 'zod';
import {
  DEGREE_SCHEMA_VERSION,
  StudentRecordSchema,
  type StudentRecord,
} from '../../types/degree';
import { isCourseCode } from './catalogLookup';

// Parsing the shared fields also strips obsolete v1 credits and per-requirement courses.
const StoredRecord = StudentRecordSchema.extend({
  schemaVersion: z.union([z.literal(1), z.literal(DEGREE_SCHEMA_VERSION)]),
});

export function readStudentRecord(data: unknown): StudentRecord | null {
  const parsed = StoredRecord.safeParse(data);
  if (!parsed.success) return null;
  const record = parsed.data;
  return {
    ...record,
    schemaVersion: DEGREE_SCHEMA_VERSION,
    courses:
      record.schemaVersion === 1
        ? record.courses.filter(course => isCourseCode(course.code))
        : record.courses,
  };
}

export function recordReadError(data: unknown): string {
  const newer =
    data &&
    typeof data === 'object' &&
    'schemaVersion' in data &&
    typeof data.schemaVersion === 'number' &&
    data.schemaVersion > DEGREE_SCHEMA_VERSION;
  return newer
    ? 'Your Workday record was saved by a newer version of the planner. It is still in browser storage.'
    : 'Your saved Workday record could not be read. It is still in browser storage.';
}
