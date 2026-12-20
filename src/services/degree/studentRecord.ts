import {
  DEGREE_SCHEMA_VERSION,
  type AppliedCourse,
  type Requirement,
  type StudentRecord,
} from '../../types/degree';
import { isCourseCode } from './catalogLookup';

/** Version 1 also listed each requirement's courses, and credit totals. */
type RecordV1 = Omit<StudentRecord, 'schemaVersion' | 'requirements'> & {
  schemaVersion: 1;
  requirements: (Requirement & { appliedCourses?: AppliedCourse[] })[];
  credits?: unknown;
};

/** Version 1 also kept Workday lines that name no course. */
function upgradeV1({
  credits: _credits,
  requirements,
  courses,
  ...rest
}: RecordV1): StudentRecord {
  return {
    ...rest,
    schemaVersion: DEGREE_SCHEMA_VERSION,
    requirements: requirements.map(
      ({ appliedCourses: _courses, ...requirement }) => requirement,
    ),
    courses: courses.filter(course => isCourseCode(course.code)),
  };
}

/**
 * The stored Workday record, or null when it can't be read. The blob is the
 * app's own output, so its shape and version are all there is to check.
 */
export function readStudentRecord(data: unknown): StudentRecord | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as StudentRecord | RecordV1;
  if (
    typeof record.major !== 'string' ||
    typeof record.degree !== 'string' ||
    !Array.isArray(record.requirements) ||
    !Array.isArray(record.courses)
  )
    return null;
  if (record.schemaVersion === 1) return upgradeV1(record);
  return record.schemaVersion === DEGREE_SCHEMA_VERSION ? record : null;
}
