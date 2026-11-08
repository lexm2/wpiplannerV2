import { describe, it, expect } from 'vitest';
import {
  acceptsToBrowseCriteria,
  effectiveAccepts,
  entryFits,
  hasRule,
  projectSlotKind,
  sheetSlots,
  slotKey,
} from '../../src/services/degree/sheet/sheetAccepts';
import type {
  SheetSection,
  SheetSlot,
  TrackingSheet,
} from '../../src/types/trackingSheet';
import { businessSheet, csSheet } from './sheetFixtures';

const slotAt = (sheet: TrackingSheet, key: string) =>
  sheetSlots(sheet).find(s => s.key === key)!;
const fits = (codes: string[], accepts: Parameters<typeof entryFits>[1]) =>
  entryFits({ codes }, accepts);

describe('slot keys', () => {
  it('uses the printed number', () => {
    const section = csSheet.sections[0];
    const slot = section.content.find(c => c.type === 'slot') as SheetSlot;
    expect(slotKey(section, slot, 4)).toBe('1');
  });

  it('falls back to the section and position for an unnumbered slot', () => {
    const section = { id: 'extra' } as SheetSection;
    const slot = { type: 'slot', n: null } as SheetSlot;
    expect(slotKey(section, slot, 3)).toBe('extra#3');
  });

  it('lists CS slots in reading order, including the split section', () => {
    const keys = sheetSlots(csSheet).map(s => s.key);
    expect(keys.slice(0, 6)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(keys.slice(6, 10)).toEqual(['7.1', '7.2', '7.3', '7.4']);
    expect(keys.indexOf('33')).toBeLessThan(keys.indexOf('34'));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps keys unique when a sheet prints a number twice', () => {
    const sheet = structuredClone(csSheet);
    const slot = sheet.sections[0].content.find(
      c => c.type === 'slot',
    ) as SheetSlot;
    const dup = { ...slot };
    sheet.sections[0].content.push(dup);
    const keys = sheetSlots(sheet).map(s => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('effectiveAccepts', () => {
  it('prefers the slot, then the section, then the kind', () => {
    const hua = csSheet.sections.find(s => s.id === 'humanities-and-arts')!;
    expect(effectiveAccepts(hua, slotAt(csSheet, '6').slot)).toEqual({
      courses: ['HU 3900', 'HU 3910'],
    });
    expect(
      effectiveAccepts(hua, slotAt(csSheet, '1').slot)?.departments,
    ).toContain('HU');
    const wpe = slotAt(csSheet, '7.1');
    expect(effectiveAccepts(wpe.section, wpe.slot)).toEqual({
      departments: ['WPE'],
    });
  });

  it('is undefined where the sheet says nothing', () => {
    const s = slotAt(csSheet, '13');
    expect(effectiveAccepts(s.section, s.slot)).toBeUndefined();
  });

  it('ignores the section for a slot whose hint is just MQP or IQP', () => {
    // CS prints its MQP slots inside the COMPUTER SCIENCE section.
    const mqp = slotAt(csSheet, '31');
    expect(mqp.section.accepts?.departments).toContain('CS');
    expect(projectSlotKind(mqp.slot)).toBe('mqp');
    expect(effectiveAccepts(mqp.section, mqp.slot)).toBeUndefined();
    const iqp = slotAt(csSheet, '10');
    expect(projectSlotKind(iqp.slot)).toBe('iqp');
    expect(effectiveAccepts(iqp.section, iqp.slot)).toBeUndefined();
    expect(projectSlotKind(slotAt(csSheet, '17').slot)).toBeNull();
  });

  it('reads a department-prefixed project hint as the project', () => {
    const slot = { ...slotAt(csSheet, '31').slot, hint: 'AE MQP' };
    expect(projectSlotKind(slot)).toBe('mqp');
    expect(projectSlotKind({ ...slot, hint: 'MA 2621 or MQP' })).toBeNull();
  });
});

describe('entryFits', () => {
  it('matches an exact course in any of its codes', () => {
    expect(fits(['CS 3013'], { courses: ['CS 3013', 'CS 4513'] })).toBe(true);
    expect(fits(['MA 2201', 'CS 2022'], { courses: ['CS 2022'] })).toBe(true);
    expect(fits(['CS 3043'], { courses: ['CS 3013'] })).toBe(false);
  });

  it('matches a department, held to minLevel when set', () => {
    const rule = { departments: ['CS'], minLevel: 2000 };
    expect(fits(['CS 2102'], rule)).toBe(true);
    expect(fits(['CS 1101'], rule)).toBe(false);
    expect(fits(['MA 2201'], rule)).toBe(false);
    expect(fits(['CS 1101'], { departments: ['CS'] })).toBe(true);
  });

  it('looks at the other code of a cross-listed course', () => {
    expect(
      fits(['MA 2201', 'CS 2022'], { departments: ['CS'], minLevel: 2000 }),
    ).toBe(true);
  });

  it('rejects a course number with no level when a level is required', () => {
    expect(fits(['CS ELEC'], { departments: ['CS'], minLevel: 1000 })).toBe(
      false,
    );
  });

  it('lets an exclusion beat a match, including through a twin code', () => {
    const rule = { departments: ['CS'], exclude: ['MA 2201'] };
    expect(fits(['CS 2022', 'MA 2201'], rule)).toBe(false);
    expect(fits(['CS 3013'], rule)).toBe(true);
  });

  it('is false, not true, without a rule', () => {
    expect(fits(['CS 3013'], undefined)).toBe(false);
    expect(fits(['CS 3013'], { exclude: ['MA 1000'] })).toBe(false);
  });

  it('tells "no rule" apart through hasRule', () => {
    expect(hasRule(undefined)).toBe(false);
    expect(hasRule({})).toBe(false);
    expect(hasRule({ exclude: ['CS 2022'] })).toBe(false);
    expect(hasRule({ courses: [] })).toBe(false);
    expect(hasRule({ departments: ['CS'] })).toBe(true);
    expect(hasRule({ courses: ['CS 3013'] })).toBe(true);
  });
});

describe('acceptsToBrowseCriteria', () => {
  it('is null for IQP and MQP slots, which have nothing to browse', () => {
    for (const key of ['10', '31']) {
      const s = slotAt(csSheet, key);
      expect(
        acceptsToBrowseCriteria(
          effectiveAccepts(s.section, s.slot),
          [],
          'x',
          key,
        ),
      ).toBeNull();
    }
  });

  it('is null for a business slot that only excludes courses', () => {
    const s = slotAt(businessSheet, '38');
    expect(s.section.accepts?.exclude?.length).toBeGreaterThan(0);
    expect(
      acceptsToBrowseCriteria(
        effectiveAccepts(s.section, s.slot),
        [],
        'x',
        '38',
      ),
    ).toBeNull();
  });

  it('turns a department and level into a filter, minus covered courses', () => {
    const s = slotAt(csSheet, '17');
    expect(
      acceptsToBrowseCriteria(
        effectiveAccepts(s.section, s.slot),
        ['CS 2102'],
        'Slot 17',
        '17',
      ),
    ).toEqual({
      allowedDepartments: ['CS'],
      minLevel: 2000,
      excludedCourses: ['CS 2102'],
      label: 'Slot 17',
      bucketId: '17',
    });
  });

  it('turns a course list into allowedCourses alone', () => {
    const s = slotAt(csSheet, '39');
    expect(
      acceptsToBrowseCriteria(
        effectiveAccepts(s.section, s.slot),
        [],
        'MA',
        '39',
      ),
    ).toEqual({
      allowedDepartments: [],
      allowedCourses: ['MA 2621', 'MA 2631'],
      excludedCourses: [],
      label: 'MA',
      bucketId: '39',
    });
  });

  it('combines both and keeps the sheet exclusions', () => {
    expect(
      acceptsToBrowseCriteria(
        { courses: ['ID 2050'], departments: ['soc'], exclude: ['SOC 1'] },
        ['ECON 1110'],
        'SS',
        '8',
      ),
    ).toMatchObject({
      allowedDepartments: ['SOC'],
      allowedCourses: ['ID 2050'],
      excludedCourses: ['SOC 1', 'ECON 1110'],
    });
  });

  it('browses WPE by its default department', () => {
    const s = slotAt(csSheet, '7.1');
    expect(
      acceptsToBrowseCriteria(
        effectiveAccepts(s.section, s.slot),
        [],
        'WPE',
        '7.1',
      )?.allowedDepartments,
    ).toEqual(['WPE']);
  });
});
