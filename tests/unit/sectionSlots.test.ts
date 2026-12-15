import { describe, it, expect } from 'vitest';
import {
  bestEmptySlot,
  sectionChoices,
  slotsBySection,
} from '../../src/services/degree/sheet/sectionSlots';
import type { SheetSlotRef } from '../../src/services/degree/sheet/sheetAccepts';
import type { SheetFill } from '../../src/services/degree/sheet/fillSheet';
import type {
  SheetSection,
  SheetSlot,
  TrackingSheet,
} from '../../src/types/trackingSheet';
import { csSheet } from './sheetFixtures';

const slot = (n: string, hint: string | null, accepts?: SheetSlot['accepts']) =>
  ({
    type: 'slot',
    n,
    hint,
    termHint: null,
    credits: 3,
    unitsLabel: '1/3',
    ...(accepts ? { accepts } : {}),
  }) satisfies SheetSlot;

const section: SheetSection = {
  id: 's',
  title: 'S',
  units: null,
  kind: 'major',
  column: 0,
  content: [
    slot('1', null),
    slot('2', 'Any CS', { departments: ['CS'] }),
    slot('3', 'CS 3000 or higher', { departments: ['CS'], minLevel: 3000 }),
    slot('4', 'MA 2201', { courses: ['MA 2201'] }),
  ],
};
const sheet = {
  id: 't',
  sections: [section],
} as unknown as TrackingSheet;
const slots = slotsBySection(sheet).get('s')!;
const taken = (...keys: string[]): SheetFill['placed'] =>
  Object.fromEntries(keys.map(k => [k, {}])) as unknown as SheetFill['placed'];
const keyOf = (ref: SheetSlotRef | null) => ref?.key ?? null;

describe('bestEmptySlot', () => {
  it('prefers the closest fit: named, then level, then department', () => {
    expect(keyOf(bestEmptySlot(slots, taken(), { codes: ['MA 2201'] }))).toBe(
      '4',
    );
    expect(keyOf(bestEmptySlot(slots, taken(), { codes: ['CS 3013'] }))).toBe(
      '3',
    );
    expect(
      keyOf(bestEmptySlot(slots, taken('3'), { codes: ['CS 3013'] })),
    ).toBe('2');
  });

  it('takes a slot with no rule before one the course would break', () => {
    expect(keyOf(bestEmptySlot(slots, taken(), { codes: ['PH 1110'] }))).toBe(
      '1',
    );
    expect(
      keyOf(bestEmptySlot(slots, taken('1'), { codes: ['PH 1110'] })),
    ).toBe('2');
  });

  it('is null when the section is full', () => {
    expect(
      bestEmptySlot(slots, taken('1', '2', '3', '4'), { codes: ['CS 3013'] }),
    ).toBeNull();
  });
});

describe('sectionChoices', () => {
  const choices = (
    placed: SheetFill['placed'],
    codes: string[],
    slotKey: string | null = null,
  ) =>
    sectionChoices(
      sheet,
      { placed, rail: [], progress: {} },
      slotsBySection(sheet),
      { codes },
      slotKey,
    )[0];

  it('fits only while an empty slot fits by rule', () => {
    expect(choices(taken(), ['CS 3013']).fits).toBe(true);
    expect(choices(taken(), ['PH 1110']).fits).toBe(false);
    expect(choices(taken('2', '3'), ['CS 3013']).fits).toBe(false);
  });

  it('is full when every slot is taken', () => {
    expect(choices(taken(), ['CS 3013']).full).toBe(false);
    expect(choices(taken('1', '2', '3', '4'), ['CS 3013']).full).toBe(true);
  });

  it('marks the section holding the course as current', () => {
    expect(choices(taken('1'), ['CS 3013'], '1').current).toBe(true);
    expect(choices(taken('1'), ['CS 3013']).current).toBe(false);
  });
});

describe('slotsBySection', () => {
  it('groups the real CS sheet by section', () => {
    const by = slotsBySection(csSheet);
    expect(by.get('wellness-and-physical-education')).toHaveLength(4);
  });
});
