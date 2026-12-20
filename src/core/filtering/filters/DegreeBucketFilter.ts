import {
  DegreeBucketFilterCriteriaSchema,
  type DegreeBucketFilterCriteria,
} from '../../../types/filters';
import { SectionBasedFilter } from '../SectionFilterPipeline';
import type { FilterableSection } from '../../../types/filterableUnit';
import { fitTier, hasRule } from '../../../services/degree/sheet/sheetAccepts';
import type { SlotAccepts } from '../../../types/trackingSheet';

/**
 * Backend-only filter that restricts the course list to what a tracking-sheet
 * slot takes: it keeps a course when it fits the slot's rule the same way the
 * sheet judges a placement (fitTier), so Browse lists what the sheet accepts.
 * Criteria that name no department or course pass everything; the Degree page
 * only sets criteria from a slot's rule, which always names something.
 *
 * Registered like SearchTextFilter (no FilterPanel component), so it never appears
 * in the UI; it is applied programmatically from the Degree page when an empty
 * slot's Browse button is used. Empty criteria is a no-op pass-through.
 *
 * A course is also matched, or dropped, through any of its cross-listed codes:
 * the same class under another code (PY 1731 taken or scheduled hides RE 1731).
 *
 * Priority 24 places it just before DepartmentFilter (25): same allowlist family,
 * but the coarser, system-imposed restriction, so it pre-filters first.
 */
export class DegreeBucketFilter implements SectionBasedFilter {
  static readonly id = 'degreeBucket';
  static readonly judges = 'course';
  static readonly criteria = DegreeBucketFilterCriteriaSchema;
  // Set by the Degree page itself, never chosen in the filter panel.
  static readonly internal = true;
  readonly id = DegreeBucketFilter.id;
  readonly criteria = DegreeBucketFilter.criteria;
  readonly name = 'Degree Slot';
  readonly description =
    'Restrict courses to those a tracking-sheet slot takes';
  readonly priority = 24;

  apply(
    sections: FilterableSection[],
    criteria: DegreeBucketFilterCriteria,
  ): FilterableSection[] {
    const accepts: SlotAccepts = {
      departments: criteria.allowedDepartments,
      courses: criteria.allowedCourses,
      minLevel: criteria.minLevel,
      exclude: criteria.excludedCourses,
    };
    if (!hasRule(accepts)) return sections;
    return sections.filter(
      fs =>
        fitTier(
          [
            `${fs.course.departmentAbbr} ${fs.course.number}`,
            ...fs.course.crossListedWith,
          ],
          accepts,
        ) !== null,
    );
  }

  getDisplayValue(criteria: DegreeBucketFilterCriteria): string {
    const base = criteria.label ?? 'Degree slot';
    const named = criteria.allowedCourses?.length
      ? `, ${criteria.allowedCourses.length} course(s)`
      : '';
    const depts = `${criteria.allowedDepartments.length} dept(s)${named}`;
    const excl = criteria.excludedCourses.length
      ? `, ${criteria.excludedCourses.length} excluded`
      : '';
    return `${base}: ${depts}${excl}`;
  }
}
