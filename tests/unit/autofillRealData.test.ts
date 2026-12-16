/**
 * Autofill on sheets as published in public/, for wording the CS fixture lacks.
 * A weekly workflow rewrites them, so this stays out of `test:deploy`.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import type { TrackingSheet } from '../../src/types/trackingSheet';
import { placesFor } from './autofillFixtures';

/** A sheet as published. */
const published = (id: string): TrackingSheet =>
  JSON.parse(
    readFileSync(
      join(import.meta.dirname, '../../public/tracking-sheets', `${id}.json`),
      'utf-8',
    ),
  ) as TrackingSheet;

describe('other sheets', () => {
  it('ignores rows that print a topic it cannot read', () => {
    // "Quantum Mechanics" and "Object Oriented (e.g., CS 2102)".
    expect(
      placesFor(['PH 2101'], { sheet: published('applied-physics-2029') }),
    ).toEqual({});
    expect(
      placesFor(['CS 3516'], { sheet: published('robotics-engineering-2029') }),
    ).toEqual({});
  });

  it('does not take "take CS 1004 first" for a place to put CS 1004', () => {
    expect(
      placesFor(['CS 1004'], {
        sheet: published('business-business-analytics-2029'),
      }),
    ).toEqual({});
  });

  it('leaves a course two sections print', () => {
    const sheet = published('information-systems-and-technology-2029');
    expect(placesFor(['ECON 1110'], { sheet })).toEqual({});
  });
});
