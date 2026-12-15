/** Shared builders for the tracking-sheet tests; the sheets are the real committed JSON. */
import type {
  AppliedCourse,
  Requirement,
  StudentRecord,
} from '../../src/types/degree';
import type { SelectedCourse } from '../../src/types/schedule';
import type { TrackingSheet } from '../../src/types/trackingSheet';
import { AcademicTerm } from '../../src/types/schedule';
import type { Course, Section } from '../../src/types/types';
import {
  classifyCategory,
  parseAcademicPeriod,
} from '../../src/services/degree/academicProgressParser';
import cs2029 from '../../public/tracking-sheets/computer-science-2029.json';
import business2029 from '../../public/tracking-sheets/business-general-business-2029.json';

export const csSheet = cs2029 as unknown as TrackingSheet;
export const businessSheet = business2029 as unknown as TrackingSheet;

export const REQ = {
  hua: 'WPI Humanities and Arts Requirement - Undergraduate',
  wpe: 'WPI Physical Education Requirement - Undergraduate',
  ss: 'WPI Social Science Requirement - Undergraduate',
  iqp: 'WPI Interactive Qualifying Project - Undergraduate',
  mqp: 'Major Qualifying Project (Computer Science BS)',
  free: 'Computer Science Free Electives Requirement',
  cs: 'Computer Science - Core Requirement',
  math: 'Computer Science - Mathematics Requirement',
  total: 'WPI Total Credits Required - Undergraduate',
  unused: 'Unused Courses',
} as const;

interface WdOptions {
  period?: string | null;
  transfer?: boolean;
  inProgress?: boolean;
  credits?: number;
  grade?: string | null;
  title?: string;
}

/** A transcript course counting for the named requirements. */
export function wd(
  code: string,
  satisfies: string[],
  opts: WdOptions = {},
): AppliedCourse {
  const [department, number] = code.split(/[ /]/);
  const transfer = opts.transfer ?? false;
  const inProgress = opts.inProgress ?? false;
  return {
    code,
    department,
    number,
    title: opts.title ?? `${code} title`,
    credits: opts.credits ?? 3,
    grade: opts.grade !== undefined ? opts.grade : inProgress ? null : 'A',
    isTransfer: transfer,
    isInProgress: inProgress,
    period: transfer
      ? null
      : parseAcademicPeriod(opts.period ?? '2025 Fall A Term'),
    satisfies,
  };
}

/** One requirement per distinct name the courses satisfy, in first-seen order. */
function requirementsFor(courses: AppliedCourse[]): Requirement[] {
  const names = [...new Set(courses.flatMap(c => c.satisfies))];
  return names.map(rawName => ({
    rawName,
    category: classifyCategory(rawName),
    scope: 'WPI',
    name: rawName,
    status: 'not_satisfied',
    creditsRequired: null,
    creditsRemaining: null,
    coursesRemaining: null,
    appliedCourses: courses.filter(c => c.satisfies.includes(rawName)),
  }));
}

export function record(
  courses: AppliedCourse[],
  extra: Partial<StudentRecord> = {},
): StudentRecord {
  return {
    schemaVersion: 1,
    major: 'Computer Science',
    degree: 'BS',
    startYear: 2025,
    importedAt: '2026-01-01T00:00:00.000Z',
    requirements: requirementsFor(courses),
    courses,
    credits: { earned: 0, inProgress: 0, transfer: 0, required: null },
    ...extra,
  };
}

function section(term: AcademicTerm): Section {
  return {
    crn: 1,
    number: 'A01',
    seats: 10,
    seatsAvailable: 5,
    actualWaitlist: 0,
    maxWaitlist: 0,
    computedTerm: term,
    isOnlineGrad: false,
    meetsWith: [],
    deliveryMode: '',
    status: '',
    startDate: '',
    endDate: '',
    periods: [],
  };
}

export function catalogCourse(
  dept: string,
  number: string,
  crossListedWith: string[] = [],
): Course {
  return {
    id: `${dept}-${number}-2026`,
    number,
    name: `${dept} ${number} title`,
    description: '',
    departmentAbbr: dept,
    departmentName: dept,
    crossListedWith,
    degreeAttributes: [],
    courseTypes: [],
    lectures: [],
    minCredits: 3,
    maxCredits: 3,
    academicYear: 2026,
  };
}

export function scheduled(
  course: Course,
  term: AcademicTerm = AcademicTerm.A,
): SelectedCourse {
  return {
    course,
    selected: { lecture: section(term) },
    isRequired: true,
    lockedSections: new Set<string>(),
  };
}
