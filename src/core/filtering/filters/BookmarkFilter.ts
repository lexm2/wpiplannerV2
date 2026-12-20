import {
  BookmarkFilterCriteriaSchema,
  type BookmarkFilterCriteria,
} from '../../../types/filters';
import type { FilterableSection } from '../../../types/filterableUnit';
import { SectionBasedFilter } from '../SectionFilterPipeline';

/**
 * Keeps the bookmarked courses. App-only: the course API has no bookmarks, so
 * AppBootstrap registers it and it is not in FILTERS. It judges whole courses,
 * so it commutes with every other filter.
 */
export class BookmarkFilter implements SectionBasedFilter {
  static readonly id = 'bookmark';
  static readonly judges = 'course';
  static readonly criteria = BookmarkFilterCriteriaSchema;
  readonly id = BookmarkFilter.id;
  readonly criteria = BookmarkFilter.criteria;
  readonly name = 'Bookmarks';
  readonly description = 'Show only bookmarked courses';
  readonly priority = 2;

  constructor(private readonly bookmarkedIds: () => readonly string[]) {}

  apply(
    sections: FilterableSection[],
    criteria: BookmarkFilterCriteria,
  ): FilterableSection[] {
    if (!criteria.showBookmarkedOnly) return sections;
    const ids = new Set(this.bookmarkedIds());
    return sections.filter(fs => ids.has(fs.course.id));
  }

  getDisplayValue(criteria: BookmarkFilterCriteria): string {
    return criteria.showBookmarkedOnly ? 'Bookmarked Only' : 'All Courses';
  }
}
