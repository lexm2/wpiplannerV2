import {
  GraduateLevelFilterCriteriaSchema,
  type GraduateLevelFilterCriteria,
} from '../../../types/filters';
import { SectionBasedFilter } from '../SectionFilterPipeline';
import type { FilterableSection } from '../../../types/filterableUnit';
import { courseLevel } from '../../../utils/courseUtils';

export class GraduateLevelFilter implements SectionBasedFilter {
  static readonly id = 'graduateLevel';
  static readonly judges = 'course';
  static readonly criteria = GraduateLevelFilterCriteriaSchema;
  readonly id = GraduateLevelFilter.id;
  readonly criteria = GraduateLevelFilter.criteria;
  readonly name = 'Graduate Level';
  readonly description = 'Filter courses by graduate/undergraduate level';
  readonly priority = 80;

  apply(
    sections: FilterableSection[],
    criteria: GraduateLevelFilterCriteria,
  ): FilterableSection[] {
    if (criteria.level === 'all') {
      return sections;
    }

    return sections.filter(fs => {
      const isGraduate = fs.course.isGraduate ?? false;

      if (criteria.level === 'graduate') {
        return isGraduate;
      } else if (criteria.level === 'undergraduate') {
        if (isGraduate) return false;
        return (
          criteria.undergradLevel === undefined ||
          courseLevel(fs.course) === criteria.undergradLevel / 1000
        );
      }

      return true;
    });
  }

  getDisplayValue(criteria: GraduateLevelFilterCriteria): string {
    switch (criteria.level) {
      case 'graduate':
        return 'Graduate Only';
      case 'undergraduate':
        return criteria.undergradLevel === undefined
          ? 'Undergraduate Only'
          : `Undergraduate Only - ${criteria.undergradLevel} level`;
      case 'all':
        return 'All Levels';
      default:
        return 'Unknown Level';
    }
  }
}
