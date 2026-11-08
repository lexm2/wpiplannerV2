import {
  DegreeBucketFilterCriteriaSchema,
  type DegreeBucketFilterCriteria,
} from '../../../types/filters';
import { SectionBasedFilter } from '../SectionFilterPipeline';
import type { FilterableSection } from '../../../types/filterableUnit';
import { candidateCodes } from '../../../services/degree/catalogLookup';

/**
 * Backend-only filter that restricts the course list to the departments eligible
 * for a degree-requirement bucket, minus any specifically-excluded course codes
 * (both derived from WPI program tracking sheets via src/constants/degreeBucketRules.ts).
 *
 * Registered like SearchTextFilter (no FilterPanel component), so it never appears
 * in the UI; it is applied programmatically from the Degree page when a requirement
 * bucket is focused. Empty criteria is a no-op pass-through.
 *
 * A course is also dropped when any of its cross-listed codes is excluded: the
 * same class under another code (PY 1731 taken or scheduled hides RE 1731).
 *
 * Priority 24 places it just before DepartmentFilter (25): same allowlist family,
 * but the coarser, system-imposed restriction, so it pre-filters first.
 */
export class DegreeBucketFilter implements SectionBasedFilter {
  static readonly id = 'degreeBucket';
  static readonly criteria = DegreeBucketFilterCriteriaSchema;
  // Set by the Degree page itself, never chosen in the filter panel.
  static readonly internal = true;
  readonly id = DegreeBucketFilter.id;
  readonly criteria = DegreeBucketFilter.criteria;
  readonly name = 'Degree Requirement';
  readonly description =
    'Restrict courses to those eligible for a degree requirement bucket';
  readonly priority = 24;

  apply(
    sections: FilterableSection[],
    criteria: DegreeBucketFilterCriteria,
  ): FilterableSection[] {
    const hasDeptRestriction = (criteria.allowedDepartments?.length ?? 0) > 0;
    const hasCourseRestriction = (criteria.allowedCourses?.length ?? 0) > 0;
    const hasExclusions = (criteria.excludedCourses?.length ?? 0) > 0;
    if (!hasDeptRestriction && !hasCourseRestriction && !hasExclusions)
      return sections;

    const allowed = new Set(
      criteria.allowedDepartments.map(d => d.toUpperCase()),
    );
    const minLevel = criteria.minLevel;
    const canonical = (codes: string[] | undefined) => {
      const out = new Set<string>();
      for (const code of codes ?? []) {
        for (const { dept, number } of candidateCodes(code)) {
          out.add(`${dept} ${number}`);
        }
      }
      return out;
    };
    // Expand via candidateCodes so cross-listed ("CS 2022/ MA 2201") and
    // unspaced ("CS2119") forms all resolve to canonical "DEPT NUMBER" keys.
    const excluded = canonical(criteria.excludedCourses);
    const allowedCourses = canonical(criteria.allowedCourses);

    const passesAllowlist = (fs: FilterableSection): boolean => {
      if (!hasDeptRestriction && !hasCourseRestriction) return true;
      const dept = fs.course.departmentAbbr.toUpperCase();
      const number = fs.course.number;
      // A named course counts under any of its cross-listed codes, but a
      // department allowance has always looked at the course's own department.
      const names = [
        `${dept} ${number}`,
        ...fs.course.crossListedWith.flatMap(listed =>
          candidateCodes(listed).map(c => `${c.dept} ${c.number}`),
        ),
      ];
      if (names.some(name => allowedCourses.has(name))) return true;
      if (!allowed.has(dept)) return false;
      if (minLevel === undefined) return true;
      const level = /^\d+/.exec(number);
      return level !== null && parseInt(level[0], 10) >= minLevel;
    };

    return sections.filter(fs => {
      if (!passesAllowlist(fs)) return false;
      if (!hasExclusions) return true;
      const dept = fs.course.departmentAbbr.toUpperCase();
      if (excluded.has(`${dept} ${fs.course.number}`)) return false;
      return !fs.course.crossListedWith.some(listed =>
        candidateCodes(listed).some(c => excluded.has(`${c.dept} ${c.number}`)),
      );
    });
  }

  getDisplayValue(criteria: DegreeBucketFilterCriteria): string {
    const base = criteria.label ?? 'Degree Requirement';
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
