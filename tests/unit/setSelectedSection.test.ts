import { describe, it, expect, vi } from 'vitest';
import { CourseSelectionService } from '../../src/services/selection/CourseSelectionService';
import type { ProfileStateManager } from '../../src/core/state/ProfileStateManager';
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
  const state = {
    getSelectedCourse: () => ({ course, selected: {} }),
    setSelectedSection: vi.fn(),
  };
  return {
    state,
    selection: new CourseSelectionService(
      state as unknown as ProfileStateManager,
    ),
  };
}

describe('setSelectedSection', () => {
  it('takes any section the course has, whatever its number looks like', async () => {
    const { state, selection } = service();
    const result = await selection.setSelectedSection(course, SPECIAL_TOPICS);
    expect(result.success).toBe(true);
    expect(state.setSelectedSection).toHaveBeenCalledWith(
      course,
      SPECIAL_TOPICS,
      'service',
    );
  });

  it('rejects a section number the course does not have', async () => {
    const { state, selection } = service();
    const result = await selection.setSelectedSection(course, 'Z99');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Z99/);
    expect(state.setSelectedSection).not.toHaveBeenCalled();
  });
});
