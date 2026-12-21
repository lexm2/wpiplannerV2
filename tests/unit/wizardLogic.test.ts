import { describe, expect, it } from 'vitest';
import { groupSectionsByTerm } from '../../src/svelte/wizardLogic';
import { AcademicTerm } from '../../src/types/schedule';
import type { Section } from '../../src/types/types';

const { A, B, C, D, F } = AcademicTerm;
const sections = [D, F, A, C, B].map(
  computedTerm => ({ number: `${computedTerm}01`, computedTerm }) as Section,
);
const order = (first?: string[]) =>
  groupSectionsByTerm(sections, first).map(g => g.term);

describe('groupSectionsByTerm', () => {
  it('goes by the calendar', () => {
    expect(order()).toEqual(['A', 'B', 'C', 'D', 'F']);
  });

  it('puts the terms a course is limited to first, and hides none', () => {
    expect(order(['C'])).toEqual(['C', 'A', 'B', 'D', 'F']);
    expect(order(['D', 'B'])).toEqual(['B', 'D', 'A', 'C', 'F']);
  });
});
