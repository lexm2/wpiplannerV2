/**
 * FilterService.filterCourses with only the bookmark filter active: the
 * result matches the section pipeline's - bookmarked courses, without the
 * ones that have no sections.
 */
import { describe, it, expect } from 'vitest';
import { FilterService } from '../../src/services/filtering/FilterService';
import { BookmarkFilter } from '../../src/core/filtering/filters/BookmarkFilter';
import { SearchTextFilter } from '../../src/core/filtering/filters/SearchTextFilter';
import { SearchIndex } from '../../src/utils/search/searchIndex';
import type { Course } from '../../src/types/types';

const searchIndex = new SearchIndex();

function course(id: string, sections: number): Course {
  return {
    id,
    number: id.replace(/^\D+/, ''),
    name: id,
    description: '',
    departmentAbbr: id.replace(/\d+$/, ''),
    departmentName: '',
    crossListedWith: [],
    degreeAttributes: [],
    courseTypes: [],
    minCredits: 3,
    maxCredits: 3,
    lectures: Array.from({ length: sections }, (_, i) => ({
      section: {
        crn: Number(id.replace(/\D/g, '')) * 10 + i,
        number: `L0${i}`,
        periods: [],
      },
      compatibleDiscussions: [],
      compatibleLabs: [],
    })) as unknown as Course['lectures'],
  };
}

describe('FilterService bookmark-only filtering', () => {
  const courses = [
    course('CS1101', 2),
    course('CS2102', 0),
    course('MA1021', 1),
    course('MA1022', 1),
  ];
  const service = new FilterService();
  service.registerFilter(
    new SearchTextFilter({ searchIndex: () => searchIndex }),
  );
  service.registerFilter(
    new BookmarkFilter(() => ['CS1101', 'CS2102', 'MA1022']),
  );

  it('keeps bookmarked courses that have sections, in order', () => {
    service.addFilter('bookmark', { showBookmarkedOnly: true });
    const kept = service.filterCourses(courses);
    const viaPipeline = service
      .resolveToCourses(service.apply(courses))
      .filter(c => ['CS1101', 'CS2102', 'MA1022'].includes(c.id));
    expect(kept.map(c => c.id)).toEqual(['CS1101', 'MA1022']);
    expect(kept).toEqual(viaPipeline);
  });

  it('drops only section-less courses when bookmarks are not limiting', () => {
    service.addFilter('bookmark', { showBookmarkedOnly: false });
    expect(service.filterCourses(courses).map(c => c.id)).toEqual([
      'CS1101',
      'MA1021',
      'MA1022',
    ]);
  });

  it('still lets search narrow and rank alongside bookmarks', () => {
    service.addFilter('bookmark', { showBookmarkedOnly: true });
    service.addFilter('searchText', { query: 'MA', professorOnly: false });
    expect(service.filterCourses(courses).map(c => c.id)).toEqual(['MA1022']);
  });
});
