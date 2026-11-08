/**
 * A tracking sheet built from the student's Workday export, for students whose
 * program has no parsed sheet. It uses the sheet shape so the page renders one
 * way, and each section's rule is the courses Workday applied to it, so
 * fillSheet puts Workday's courses where Workday put them.
 */
import type {
  Requirement,
  RequirementCategory,
  StudentRecord,
} from '../../../types/degree';
import type {
  SectionKind,
  SheetSection,
  SheetSlot,
  TrackingSheet,
} from '../../../types/trackingSheet';
import { candidateCodes } from '../catalogLookup';
import { classYearFromRecord } from './sheetSelection';

export const TRACKING_SHEET_INDEX_URL =
  'https://www.wpi.edu/student-experience/resources/academic-advising/program-tracking-sheets';

const WPE_CREDITS = 0.75;
const COURSE_CREDITS = 3;

/** Requirements that total things up rather than name something to fill. */
const SKIPPED: ReadonlySet<RequirementCategory> = new Set([
  'total_credits',
  'residency',
  'mqp_completion',
  'iqp_completion',
  'hua_completion',
  'unused',
]);

const KIND_FOR_CATEGORY: Partial<Record<RequirementCategory, SectionKind>> = {
  hua: 'hua',
  social_science: 'social_science',
  physical_education: 'wpe',
  iqp: 'iqp',
  mqp: 'mqp',
  free_electives: 'free_electives',
  major_specific: 'major',
};

const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const STATUS_LABEL = {
  satisfied: 'Satisfied',
  in_progress: 'In progress',
  not_satisfied: 'Not satisfied',
} as const;

/** Workday's own verdict on the requirement, since a section here can look empty while Workday counts it met. */
function statusLine(req: Requirement): string {
  const parts: string[] = [STATUS_LABEL[req.status]];
  if (req.creditsRemaining)
    parts.push(`${req.creditsRemaining} credits remaining`);
  else if (req.coursesRemaining)
    parts.push(
      `${req.coursesRemaining} ${req.coursesRemaining === 1 ? 'course' : 'courses'} remaining`,
    );
  return `Workday: ${parts.join(', ')}`;
}

function slotCount(req: Requirement, perSlot: number): number {
  const applied = req.appliedCourses.length;
  if (req.creditsRequired !== null)
    return Math.max(Math.ceil(req.creditsRequired / perSlot), applied);
  return Math.max(applied + (req.coursesRemaining ?? 0), 1);
}

export function sheetFromRecord(record: StudentRecord): TrackingSheet {
  const eligible = record.requirements.filter(
    r => !SKIPPED.has(r.category) && KIND_FOR_CATEGORY[r.category],
  );
  const kindOf = (r: Requirement) => KIND_FOR_CATEGORY[r.category]!;
  const ordered = [
    ...eligible.filter(r => kindOf(r) !== 'major'),
    ...eligible.filter(r => kindOf(r) === 'major'),
  ];

  const usedIds = new Set<string>();
  let next = 1;
  const sections: SheetSection[] = ordered.map(req => {
    const kind = kindOf(req);
    const wpe = kind === 'wpe';
    const credits = wpe ? WPE_CREDITS : COURSE_CREDITS;

    const base = slug(req.name) || 'requirement';
    let id = base;
    for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`;
    usedIds.add(id);

    const slots: SheetSlot[] = Array.from(
      { length: slotCount(req, credits) },
      () => ({
        type: 'slot',
        n: String(next++),
        hint: null,
        termHint: null,
        credits,
        unitsLabel: wpe ? '1/12' : '1/3',
      }),
    );
    const codes = [
      ...new Set(
        req.appliedCourses.flatMap(c =>
          candidateCodes(c.code).map(x => `${x.dept} ${x.number}`),
        ),
      ),
    ];
    return {
      id,
      title: req.name,
      units:
        req.creditsRequired !== null ? `${req.creditsRequired} credits` : null,
      kind,
      column: kind === 'major' ? 1 : 0,
      content: [{ type: 'text', text: statusLine(req) }, ...slots],
      ...(codes.length ? { accepts: { courses: codes } } : {}),
    };
  });

  const title = record.degree
    ? `${record.major} (${record.degree})`
    : record.major;
  return {
    id: `workday:${slug(record.major)}`,
    program: record.major,
    concentration: null,
    // The type has no "unknown"; 0 never matches a real class.
    classYear: classYearFromRecord(record) ?? 0,
    title,
    effective: null,
    source: { url: TRACKING_SHEET_INDEX_URL, page: 1 },
    notes: [],
    sections,
  };
}
