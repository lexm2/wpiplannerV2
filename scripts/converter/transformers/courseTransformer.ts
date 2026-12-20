import { WorkdaySection } from '../types/workdayTypes.js';
import { PlannerCourse } from '../types/outputTypes.js';
import {
  transformSection,
  categorizeSections,
  isSpecialSection,
} from './sectionTransformer.js';
import { buildLectureGroups } from './lectureGroupBuilder.js';
import {
  sanitizeHTML,
  extractCategory,
  stripUnits,
} from '../utils/htmlSanitizer.js';
import { extractPrerequisites } from '../utils/prerequisites.js';
import { ConverterConfig } from '../ConverterConfig.js';
import { offeringCategory, unionTagValues } from '../utils/courseTags.js';
import { courseCodeOf } from '../utils/workdayRow.js';

const COMPANION_FORMATS = new Set(['Laboratory', 'Discussion']);

// Workday's marker for an interest list, not a kind of course.
const PLACEHOLDER_COURSE_TYPE = 'Waitlist Section';

export function transformCourse(
  workdaySections: WorkdaySection[],
  departmentAbbrev: string,
  config: ConverterConfig,
  crossListedWith: string[],
): PlannerCourse {
  if (workdaySections.length === 0) {
    throw new Error('Cannot transform course with no sections');
  }

  const firstSection = workdaySections[0];

  const courseSection = firstSection.Course_Section;
  const subjectAndNumber = courseCodeOf(firstSection);
  const courseNumber = subjectAndNumber.substring(
    subjectAndNumber.indexOf(' ') + 1,
  );

  const courseTitle = firstSection.Course_Title;
  const titleDashIndex = courseTitle.indexOf('-');
  const rawName =
    titleDashIndex !== -1
      ? courseTitle.substring(titleDashIndex + 1)
      : courseSection.substring(courseSection.lastIndexOf('-') + 1);
  // Workday sometimes prefixes a title with a standalone period or colon.
  const courseName = rawName.trim().replace(/^[.:]\s+/, '');

  const isSpecialCourse = isSpecialSection(
    courseSection,
    subjectAndNumber,
    config,
  );

  const descriptionRaw = isSpecialCourse
    ? firstSection.Course_Description
    : firstSection.Course_Section_Description;

  const { category: describedCategory, cleanedHtml } =
    extractCategory(descriptionRaw);
  const description = stripUnits(sanitizeHTML(cleanedHtml));
  const { recommendedBackground, prerequisites } =
    extractPrerequisites(description);

  const isGraduate = firstSection.Academic_Level === 'Graduate';

  // Parse fall year from "2025 - 2026 Academic Year"
  const academicYear = parseInt(firstSection.Academic_Year);

  const plannerSections = workdaySections.map(ws =>
    transformSection(ws, config),
  );

  // Interest lists are waitlist placeholders, mostly listed at 0 credits, so
  // only sections a student can enroll in set the range, and of those the
  // ones that head a lecture group: every section repeats the course's
  // credits, and the odd companion is mislabeled (PH 1110's AD08 says 0).
  // Lab-only courses use their labs, and a course with nothing but
  // placeholders falls back to them.
  const enrollable = workdaySections.filter(
    ws => !ws.Course_Section.includes('Interest List'),
  );
  const heads = enrollable.filter(
    ws => !COMPANION_FORMATS.has(ws.Instructional_Format),
  );
  const credited = [heads, enrollable, workdaySections].find(
    rows => rows.length > 0,
  )!;
  const credits = credited.map(ws => parseFloat(ws.Credits) || 0);

  // Tags sit on each section. Offering Pattern never varies within a
  // course; attributes and types do in a few topic courses (FY 1101's
  // sections count for different areas, HU 3900's are Art, Music or
  // Theatre), so the course carries what any of its sections has.
  const tags = (enrollable.length > 0 ? enrollable : workdaySections).map(
    ws => ws.Course_Tags,
  );
  const category = offeringCategory(tags) ?? describedCategory;
  const degreeAttributes = unionTagValues(tags, 'Degree Attribute');
  const courseTypes = unionTagValues(tags, 'Course Type').filter(
    type => type !== PLACEHOLDER_COURSE_TYPE,
  );

  const categorized = categorizeSections(plannerSections);

  const lectures = buildLectureGroups(categorized);

  lectures.push(
    ...categorized.other.map(section => ({
      section,
      compatibleDiscussions: [],
      compatibleLabs: [],
    })),
  );

  const standaloneLabs =
    lectures.length === 0 && categorized.labs.length > 0
      ? categorized.labs
      : undefined;

  return {
    id: `${departmentAbbrev}-${courseNumber}-${academicYear}`,
    number: courseNumber,
    name: courseName,
    description,
    category,
    degreeAttributes,
    courseTypes,
    crossListedWith,
    recommendedBackground,
    prerequisites,
    minCredits: Math.min(...credits),
    maxCredits: Math.max(...credits),
    isGraduate,
    academicYear,
    lectures,
    standaloneLabs,
  };
}
