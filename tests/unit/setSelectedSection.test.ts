import { describe, it, expect } from 'vitest';
import { CourseSelectionService } from '../../src/services/selection/CourseSelectionService';
import { fakeStorage, makeProfileStateManager } from './profileStateFixtures';
import type { Course } from '../../src/types/types';

// Catalog section numbers are free text: hundreds of real ones read like this.
const SPECIAL_TOPICS = 'A01 - ST: AI in Molecular Life Sciences';

const course = {
  id: 'BCB-4002-2026',
  departmentAbbr: 'BCB',
  number: '4002',
  lectures: [
    {
      section: { number: SPECIAL_TOPICS },
      compatibleDiscussions: [{ number: 'AD01' }],
      compatibleLabs: [],
    },
  ],
} as unknown as Course;

function service() {
  const psm = makeProfileStateManager(fakeStorage().storage);
  psm.setActiveSchedule(psm.createSchedule('A').id);
  psm.selectCourse(course);
  return { psm, selection: new CourseSelectionService(psm) };
}

describe('setSelectedSection', () => {
  it('takes any section the course has, whatever its number looks like', async () => {
    const { psm, selection } = service();
    const result = await selection.setSelectedSection(course, SPECIAL_TOPICS);
    expect(result.success).toBe(true);
    expect(psm.getSelectedCourse(course)?.selected.lecture?.number).toBe(
      SPECIAL_TOPICS,
    );
  });

  it('rejects a section number the course does not have', async () => {
    const { psm, selection } = service();
    const result = await selection.setSelectedSection(course, 'Z99');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Z99/);
    expect(psm.getSelectedCourse(course)?.selected).toEqual({});
  });
});
