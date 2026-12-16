/** Shared builders for the tracking-sheet tests; the sheets are read from WPI's PDFs. */
import type {
  AppliedCourse,
  Requirement,
  StudentRecord,
} from '../../src/types/degree';
import type { SelectedCourse } from '../../src/types/schedule';
import { AcademicTerm } from '../../src/types/schedule';
import type { Course, Section } from '../../src/types/types';
import {
  classifyCategory,
  parseAcademicPeriod,
} from '../../src/services/degree/academicProgressParser';
import { sheetOf } from './pageFixtures';

export const csSheet = sheetOf(
  'computer-science-2030',
  'Computer Science',
  2030,
);
export const bmeSheet = sheetOf(
  'biomedical-engineering-2029',
  'Biomedical Engineering',
  2029,
);

/** Keys of the CS sheet's boxes, by the row number WPI prints. */
export const CS = {
  hua1: 'humanities-and-arts/1',
  huaSeminar: 'humanities-and-arts/hu-3900-or-hu-3910/1',
  wpe: (n: number) => `wellness-and-physical-education/${n}`,
  ss: (n: number) => `social-science/${n}`,
  iqp1: 'the-interactive-qualifying-project/iqp/1',
  free: (n: number) => `free-electives/${n}`,
  anyCs: 'computer-science/any-cs-1101-1102-recommended/1',
  cs2000: (n: number) => `computer-science/cs-2000-or-higher/${n}`,
  systems: 'computer-science/systems/1',
  cs4000: (n: number) => `computer-science/cs-4000-or-higher/${n}`,
  mqp: (n: number) => `computer-science/mqp/${n}`,
  ma1000: (n: number) => `mathematics/ma-1000-or-higher/${n}`,
  probability: 'mathematics/ma-2621-or-2631/1',
  science: (n: number) => `basic-science-and-or-engineering-science/${n}`,
} as const;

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
