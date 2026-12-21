import { describe, it, expect } from 'vitest';
import { acceptsCriteria } from '../../src/core/filtering/SectionFilterPipeline';
import { DegreeBucketFilter } from '../../src/core/filtering/filters/DegreeBucketFilter';
import type { DegreeBucketFilterCriteria } from '../../src/types/filters';
import type { FilterableSection } from '../../src/types/filterableUnit';
import { SectionType, type Course, type Section } from '../../src/types/types';

function course(dept: string, number: string): Course {
  return {
    id: `${dept}-${number}-2026`,
    number,
    name: `${dept} ${number}`,
    description: '',
    departmentAbbr: dept,
    departmentName: dept,
    crossListedWith: [],
    degreeAttributes: [],
    courseTypes: [],
    lectures: [],
    minCredits: 3,
    maxCredits: 3,
    academicYear: 2026,
  };
}

function fs(dept: string, number: string): FilterableSection {
  return {
    course: course(dept, number),
    section: { number: 'A01' } as unknown as Section,
    sectionType: SectionType.LECTURE,
  };
}

const filter = new DegreeBucketFilter();
const codes = (sections: FilterableSection[]) =>
  sections.map(s => `${s.course.departmentAbbr} ${s.course.number}`);

describe('DegreeBucketFilter', () => {
  const sample = [
    fs('CS', '3013'),
    fs('CS', '2119'),
    fs('MA', '1021'),
    fs('BME', '1004'),
  ];

  it('passes through when both lists are empty', () => {
    const c: DegreeBucketFilterCriteria = {
      allowedDepartments: [],
      excludedCourses: [],
    };
    expect(filter.apply(sample, c)).toBe(sample);
  });

  it('drops sections whose department is not allowed', () => {
    const c: DegreeBucketFilterCriteria = {
      allowedDepartments: ['CS'],
      excludedCourses: [],
    };
    expect(codes(filter.apply(sample, c))).toEqual(['CS 3013', 'CS 2119']);
  });

  it('drops an excluded course even when its department is allowed', () => {
    const c: DegreeBucketFilterCriteria = {
      allowedDepartments: ['CS'],
      excludedCourses: ['CS 2119'],
    };
    expect(codes(filter.apply(sample, c))).toEqual(['CS 3013']);
  });

  it('drops an excluded course from several allowed departments', () => {
    const c: DegreeBucketFilterCriteria = {
      allowedDepartments: ['CS', 'MA', 'BME'],
      excludedCourses: ['BME 1004'],
    };
    expect(codes(filter.apply(sample, c))).toEqual([
      'CS 3013',
      'CS 2119',
      'MA 1021',
    ]);
  });

  it('expands cross-listed excluded entries to both identities', () => {
    const sections = [fs('CS', '2022'), fs('MA', '2201'), fs('CS', '3013')];
    const c: DegreeBucketFilterCriteria = {
      allowedDepartments: ['CS', 'MA'],
      excludedCourses: ['CS 2022/ MA 2201'],
    };
    expect(codes(filter.apply(sections, c))).toEqual(['CS 3013']);
  });

  it('matches departments case-insensitively', () => {
    const sections = [fs('cs', '3013'), fs('Ma', '1021')];
    const c: DegreeBucketFilterCriteria = {
      allowedDepartments: ['CS'],
      excludedCourses: [],
    };
    expect(codes(filter.apply(sections, c))).toEqual(['cs 3013']);
  });

  it('drops a course whose cross-listed code is excluded', () => {
    const twin = fs('RE', '1731');
    twin.course.crossListedWith = ['PY 1731'];
    const other = fs('RE', '2000');
    other.course.crossListedWith = ['PY 2000'];
    const c: DegreeBucketFilterCriteria = {
      allowedDepartments: ['RE'],
      excludedCourses: ['PY 1731'],
    };
    expect(codes(filter.apply([twin, other], c))).toEqual(['RE 2000']);
  });

  it('acceptsCriteria accepts well-formed and rejects malformed input', () => {
    expect(
      acceptsCriteria(filter, {
        allowedDepartments: ['CS'],
        excludedCourses: [],
      }),
    ).toBe(true);
    expect(
      acceptsCriteria(filter, {
        allowedDepartments: 'CS',
        excludedCourses: [],
      }),
    ).toBe(false);
    expect(
      acceptsCriteria(filter, { allowedDepartments: [1], excludedCourses: [] }),
    ).toBe(false);
    expect(acceptsCriteria(filter, null)).toBe(false);
  });

  it('getDisplayValue summarizes the bucket', () => {
    expect(
      filter.getDisplayValue({
        allowedDepartments: ['CS', 'MA'],
        excludedCourses: ['CS 2119'],
        label: 'CS',
      }),
    ).toBe('CS: 2 dept(s), 1 excluded');
  });

  describe('allowedCourses and minLevel', () => {
    const pool = [
      fs('CS', '1101'),
      fs('CS', '2119'),
      fs('CS', '4241'),
      fs('MA', '2621'),
      fs('MA', '1021'),
      fs('BME', '1004'),
    ];

    it('lets a named course through with no department allowed', () => {
      const c: DegreeBucketFilterCriteria = {
        allowedDepartments: [],
        allowedCourses: ['MA 2621', 'MA 2631'],
        excludedCourses: [],
      };
      expect(codes(filter.apply(pool, c))).toEqual(['MA 2621']);
    });

    it('unions named courses with allowed departments', () => {
      const c: DegreeBucketFilterCriteria = {
        allowedDepartments: ['CS'],
        allowedCourses: ['MA 2621'],
        excludedCourses: [],
      };
      expect(codes(filter.apply(pool, c))).toEqual([
        'CS 1101',
        'CS 2119',
        'CS 4241',
        'MA 2621',
      ]);
    });

    it('holds allowed departments to minLevel', () => {
      const c: DegreeBucketFilterCriteria = {
        allowedDepartments: ['CS'],
        minLevel: 2000,
        excludedCourses: [],
      };
      expect(codes(filter.apply(pool, c))).toEqual(['CS 2119', 'CS 4241']);
    });

    it('does not apply minLevel to a named course', () => {
      const c: DegreeBucketFilterCriteria = {
        allowedDepartments: ['CS'],
        allowedCourses: ['CS 1101'],
        minLevel: 4000,
        excludedCourses: [],
      };
      expect(codes(filter.apply(pool, c))).toEqual(['CS 1101', 'CS 4241']);
    });

    it('still applies exclusions to named courses and levels', () => {
      const c: DegreeBucketFilterCriteria = {
        allowedDepartments: ['CS'],
        allowedCourses: ['MA 2621'],
        minLevel: 2000,
        excludedCourses: ['CS 4241', 'MA 2621'],
      };
      expect(codes(filter.apply(pool, c))).toEqual(['CS 2119']);
    });

    it('matches a named course under its cross-listed code', () => {
      const twin = fs('MA', '2201');
      twin.course.crossListedWith = ['CS 2022'];
      const c: DegreeBucketFilterCriteria = {
        allowedDepartments: [],
        allowedCourses: ['CS 2022'],
        excludedCourses: [],
      };
      expect(codes(filter.apply([twin, ...pool], c))).toEqual(['MA 2201']);
    });

    it('excludes a named course through a cross-listed exclusion', () => {
      const twin = fs('MA', '2201');
      twin.course.crossListedWith = ['CS 2022'];
      const c: DegreeBucketFilterCriteria = {
        allowedDepartments: [],
        allowedCourses: ['MA 2201'],
        excludedCourses: ['CS 2022'],
      };
      expect(filter.apply([twin], c)).toEqual([]);
    });

    it('passes a cross-listed course through its twin department', () => {
      const twin = fs('MA', '2201');
      twin.course.crossListedWith = ['CS 2022'];
      const c: DegreeBucketFilterCriteria = {
        allowedDepartments: ['CS'],
        excludedCourses: [],
      };
      expect(codes(filter.apply([twin], c))).toEqual(['MA 2201']);
    });

    it('applies minLevel to the code that is in the allowed department', () => {
      const high = fs('IMGD', '4000');
      high.course.crossListedWith = ['CS 4241'];
      const low = fs('IMGD', '4000');
      low.course.crossListedWith = ['CS 1101'];
      const c: DegreeBucketFilterCriteria = {
        allowedDepartments: ['CS'],
        minLevel: 4000,
        excludedCourses: [],
      };
      // IMGD 4000 is 4000-level but not in CS; only the CS code's level counts.
      expect(filter.apply([high, low], c)).toEqual([high]);
    });

    it('still drops a cross-listed course that matches an exclusion', () => {
      const twin = fs('IMGD', '4000');
      twin.course.crossListedWith = ['CS 4241'];
      const c: DegreeBucketFilterCriteria = {
        allowedDepartments: ['CS'],
        minLevel: 4000,
        excludedCourses: ['IMGD 4000'],
      };
      expect(filter.apply([twin], c)).toEqual([]);
    });

    it('summarizes named courses in the display value', () => {
      expect(
        filter.getDisplayValue({
          allowedDepartments: [],
          allowedCourses: ['MA 2621', 'MA 2631'],
          excludedCourses: [],
          label: 'Stats',
        }),
      ).toBe('Stats: 0 dept(s), 2 course(s)');
    });
  });
});
