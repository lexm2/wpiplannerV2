import { describe, expect, it } from 'vitest';
import {
  unpicked,
  workdayYears,
} from '../../src/services/degree/workdaySchedule';
import { AcademicTerm } from '../../src/types/schedule';
import type { Course, Department, Section } from '../../src/types/types';
import { record, wd } from './sheetFixtures';

const { A, B, C, F } = AcademicTerm;

const section = (
  number: string,
  computedTerm: AcademicTerm,
  extra: Partial<Section> = {},
): Section => ({ number, computedTerm, ...extra }) as Section;

const lecture = (
  s: Section,
  discussions: Section[] = [],
  labs: Section[] = [],
) => ({
  section: s,
  compatibleDiscussions: discussions,
  compatibleLabs: labs,
});

function course(
  code: string,
  lectures: Course['lectures'],
  extra: Partial<Course> = {},
): Course {
  const [departmentAbbr, number] = code.split(' ');
  return {
    id: `${departmentAbbr}-${number}-2026`,
    departmentAbbr,
    number,
    academicYear: 2026,
    lectures,
    ...extra,
  } as Course;
}

const catalog = (...courses: Course[]): Department[] =>
  [...new Set(courses.map(c => c.departmentAbbr))].map(abbreviation => ({
    abbreviation,
    name: abbreviation,
    courses: courses.filter(c => c.departmentAbbr === abbreviation),
  }));

const taking = (code: string, period = '2026 Fall A Term') =>
  wd(code, [], { period, inProgress: true });

const only = (c: Course, period?: string) =>
  workdayYears(
    record([taking(`${c.departmentAbbr} ${c.number}`, period)]),
    catalog(c),
  )[0].courses[0];

describe('workdayYears', () => {
  it('takes the years the catalog covers and leaves out transfer credit', () => {
    const cs = course('CS 3733', [lecture(section('A01', A))]);
    const years = workdayYears(
      record([
        wd('CS 1102', [], { period: '2025 Fall A Term' }),
        wd('MA 1021', [], { transfer: true }),
        taking('CS 3733'),
      ]),
      catalog(cs),
    );
    expect(years).toHaveLength(1);
    expect(years[0].year).toBe(2026);
    expect(years[0].courses.map(c => c.course.id)).toEqual(['CS-3733-2026']);
    expect(years[0].missing).toEqual([]);
  });

  it('counts C and D term toward the year that began the fall before', () => {
    const c = course('CS 3013', [lecture(section('C01', C))]);
    expect(only(c, '2027 Spring C Term').allowedTerms).toEqual(['C']);
  });

  it('finds a course by its cross-listing and names the ones it cannot', () => {
    const ma = course('MA 2201', [lecture(section('A01', A))]);
    const [year] = workdayYears(
      record([taking('CS 2022/ MA 2201'), taking('ID 9999')]),
      catalog(ma),
    );
    expect(year.courses.map(c => c.course.id)).toEqual(['MA-2201-2026']);
    expect(year.missing).toEqual(['ID 9999']);
  });

  it('picks the sections when the term has only one way to take the course', () => {
    const a = section('A01', A);
    const lab = section('AX01', A);
    const wait = section('Interest List', A, { isInterestList: true });
    const c = course('CS 3733', [
      lecture(wait),
      lecture(a, [], [lab]),
      lecture(section('B01', B)),
    ]);
    expect(only(c)).toMatchObject({
      selected: { lecture: a, lab },
      allowedTerms: ['A'],
    });
  });

  it('picks nothing when there is a choice, of lecture or of lab', () => {
    const two = course('CS 1', [
      lecture(section('A01', A)),
      lecture(section('A02', A)),
    ]);
    const labs = course('CS 2', [
      lecture(section('A01', A), [], [section('AX1', A), section('AX2', A)]),
    ]);
    const picks = [only(two), only(labs)];
    for (const sc of picks) expect(sc.selected).toEqual({});
    expect(unpicked(picks)).toEqual(['CS 1 (A Term)', 'CS 2 (A Term)']);
  });

  it('reads a semester course, and one that is only a lab', () => {
    const wpe = section('F01', F);
    expect(
      only(course('WPE 1601', [lecture(wpe)]), '2026 Fall Semester').selected,
    ).toEqual({ lecture: wpe });
    const lab = section('A01', A);
    expect(
      only(course('CH 1', undefined, { standaloneLabs: [lab] })).selected,
    ).toEqual({ lab });
  });

  it('limits nothing when the term is not one the course is offered in', () => {
    const c = course('CS 3733', [lecture(section('B01', B))]);
    const sc = only(c);
    expect(sc.selected).toEqual({});
    expect(sc.allowedTerms).toBeUndefined();
  });

  it('keeps one course for two terms of it, with no section picked', () => {
    const c = course('CS 3733', [
      lecture(section('A01', A)),
      lecture(section('B01', B)),
    ]);
    const [year] = workdayYears(
      record([taking('CS 3733'), taking('CS 3733', '2026 Fall B Term')]),
      catalog(c),
    );
    expect(year.courses).toHaveLength(1);
    expect(year.courses[0]).toMatchObject({
      selected: {},
      allowedTerms: ['A', 'B'],
    });
  });
});
