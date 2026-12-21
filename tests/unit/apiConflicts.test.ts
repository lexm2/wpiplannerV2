/**
 * The course API's conflict detection between a student's courses
 * (src/api/conflicts.ts).
 */
import { describe, expect, it } from 'vitest';
import { AFTER_A, BEFORE_A, call, callOn, endpoints } from './courseApiFixture';

describe('conflicts', () => {
  it('pairs a semester section with the quarter it overlaps', async () => {
    const { body } = await call('/conflicts', { crns: [3, 1, 4] });
    expect(body.conflicts).toEqual([
      {
        a: { crn: 3, section: 'F01', term: 'F', courses: ['CS 1101'] },
        b: { crn: 1, section: 'AL01', term: 'A', courses: ['CS 2102'] },
        overlaps: [{ days: ['M', 'R'], start: '10:00', end: '10:50' }],
      },
    ]);
  });

  it('names the shared time, dedupes CRNs and takes a single one', async () => {
    const pair = await call('/conflicts', { crns: [30, 40, 40] });
    expect(pair.body).toMatchObject({ checked: [30, 40], duplicates: [40] });
    expect(pair.body.conflicts[0].overlaps).toEqual([
      { days: ['M'], start: '18:00', end: '20:50' },
    ]);
    const one = await call('/conflicts', { crns: [30] });
    expect(one.body).toEqual({
      checked: [30],
      duplicates: [],
      conflicts: [],
      busyConflicts: [],
      busyBlocks: 0,
      issues: [],
      dataAsOf: '2026-09-02T00:00:00Z',
      dataAgeDays: 0,
    });
  });

  it('checks the CRNs make a registrable set', async () => {
    const kinds = async (crns: number[], today = BEFORE_A) => {
      const { body } = await callOn(endpoints(today).api, '/conflicts', {
        crns,
      });
      return body.issues.map((i: { kind: string }) => i.kind);
    };
    // BX02 goes with BL02 only, so BL01 is still without a lab of its own.
    expect(await kinds([20, 23])).toEqual(['unpaired', 'missingCompanion']);
    expect(await kinds([21, 23])).toEqual([]);
    // A lab with no lecture, and a lecture with no lab.
    expect(await kinds([22])).toEqual(['unpaired']);
    expect(await kinds([20])).toEqual(['missingCompanion']);
    // Two lectures of one course, each still missing nothing: BX01 fits both.
    expect(await kinds([20, 21, 22])).toEqual(['sameCourse']);
    expect(await kinds([9])).toEqual(['interestList']);
    expect(await kinds([40])).toEqual(['full']);
    expect(await kinds([8])).toEqual(['lowSeats']);
    // MA 1021's AL01 is full, and in a term that has ended.
    expect(await kinds([5], AFTER_A)).toEqual(['ended', 'full']);
  });

  it('checks the known CRNs and lists unknown ones as problems', async () => {
    const { status, body } = await call('/conflicts', { crns: [3, 42, 1] });
    expect(status).toBe(200);
    expect(body.checked).toEqual([3, 1]);
    expect(body.conflicts).toHaveLength(1);
    expect(body.issues[0]).toMatchObject({
      severity: 'error',
      kind: 'unknownCrn',
      crns: [42],
    });
  });

  it('reports sections meeting during a busy block, in any term', async () => {
    const { body } = await call('/conflicts', {
      crns: [8, 40],
      busy: [{ days: ['T', 'R'], start: '13:00', end: '17:00', label: 'work' }],
    });
    // RBE 1001 BL01 meets T and F 13:00-14:50; PSY 1400 only Monday nights.
    expect(body.busyConflicts).toEqual([
      {
        section: { crn: 8, section: 'BL01', term: 'B', courses: ['RBE 1001'] },
        busy: { label: 'work', days: ['T', 'R'], start: '13:00', end: '17:00' },
        overlaps: [{ days: ['T'], start: '13:00', end: '14:50' }],
      },
    ]);
    const backwards = await call('/conflicts', {
      crns: [8],
      busy: [{ days: ['T'], start: '17:00', end: '13:00' }],
    });
    expect(backwards.status).toBe(400);
  });
});
