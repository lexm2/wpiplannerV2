import { describe, it, expect } from 'vitest';
import {
  acceptsToBrowseCriteria,
  compareSlotFit,
  fitTier,
  hasRule,
  slotFit,
} from '../../src/services/degree/sheet/sheetAccepts';
import { CS, csSheet } from './sheetFixtures';

const acceptsOf = (key: string) =>
  csSheet.boxes.find(b => b.key === key)?.accepts;

describe('hasRule', () => {
  it('needs something a course could match', () => {
    expect(hasRule(undefined)).toBe(false);
    expect(hasRule({})).toBe(false);
    expect(hasRule({ exclude: ['CS 2022'] })).toBe(false);
    expect(hasRule({ courses: [] })).toBe(false);
    expect(hasRule({ departments: ['CS'] })).toBe(true);
    expect(hasRule({ courses: ['CS 3013'] })).toBe(true);
  });
});

describe('fitTier', () => {
  it('matches an exact course in any of its codes', () => {
    expect(fitTier(['CS 3013'], { courses: ['CS 3013'] })).toBe('course');
    expect(fitTier(['MA 2201', 'CS 2022'], { courses: ['CS 2022'] })).toBe(
      'course',
    );
    expect(fitTier(['CS 3043'], { courses: ['CS 3013'] })).toBeNull();
  });

  it('matches a department, held to minLevel when set', () => {
    const rule = { departments: ['CS'], minLevel: 2000 };
    expect(fitTier(['CS 2102'], rule)).toBe('level');
    expect(fitTier(['CS 1101'], rule)).toBeNull();
    expect(fitTier(['CS ELEC'], rule)).toBeNull();
    expect(fitTier(['CS 534'], rule)).toBe('level');
    expect(fitTier(['CS 210X'], rule)).toBe('level');
    expect(fitTier(['CS 210X'], { ...rule, minLevel: 4000 })).toBeNull();
    expect(fitTier(['CS 1101'], { departments: ['CS'] })).toBe('department');
    expect(fitTier(['MA 2201', 'CS 2022'], rule)).toBe('level');
  });

  it('lets an exclusion beat a match, including through a twin code', () => {
    const rule = { departments: ['CS'], exclude: ['MA 2201'] };
    expect(fitTier(['CS 2022', 'MA 2201'], rule)).toBeNull();
    expect(fitTier(['CS 3013'], rule)).toBe('department');
  });

  it('says nothing without a rule', () => {
    expect(fitTier(['CS 3013'], undefined)).toBeNull();
    expect(fitTier(['CS 3013'], { exclude: ['MA 1000'] })).toBeNull();
  });
});

it('ranks a named fit, then the higher level, then a department, then no rule', () => {
  const fits = [
    slotFit(null, { departments: ['MA'] }),
    slotFit(null, undefined),
    slotFit('department', { departments: ['CS'] }),
    slotFit('level', {
      courses: ['CS 1101'],
      departments: ['CS'],
      minLevel: 2000,
    }),
    slotFit('level', { departments: ['CS'], minLevel: 2000 }),
    slotFit('level', { departments: ['CS'], minLevel: 4000 }),
    slotFit('course', { courses: ['CS 3013'] }),
  ];
  expect([...fits].sort(compareSlotFit)).toEqual([...fits].reverse());
});

describe('acceptsToBrowseCriteria', () => {
  it('is null for a project row, which has nothing to browse', () => {
    for (const key of [CS.iqp1, CS.mqp(1)])
      expect(acceptsToBrowseCriteria(acceptsOf(key), [], 'x', key)).toBeNull();
  });

  it('turns a department and level into a filter, minus covered courses', () => {
    expect(
      acceptsToBrowseCriteria(
        { departments: ['CS'], minLevel: 2000, exclude: ['CS 2119'] },
        ['CS 2102'],
        'Row 17',
        'ref',
      ),
    ).toEqual({
      allowedDepartments: ['CS'],
      minLevel: 2000,
      excludedCourses: ['CS 2119', 'CS 2102'],
      label: 'Row 17',
      slotRef: 'ref',
    });
  });

  it('combines a course list with departments and keeps the exclusions', () => {
    expect(
      acceptsToBrowseCriteria(
        { courses: ['ID 2050'], departments: ['soc'], exclude: ['SOC 1'] },
        ['ECON 1110'],
        'SS',
        'ref',
      ),
    ).toMatchObject({
      allowedDepartments: ['SOC'],
      allowedCourses: ['ID 2050'],
      excludedCourses: ['SOC 1', 'ECON 1110'],
    });
  });
});
