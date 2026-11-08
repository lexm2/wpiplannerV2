import { describe, it, expect } from 'vitest';
import {
  filledSlotName,
  gradeLabel,
  mismatchText,
  sheetTitle,
  slotName,
  statusWords,
} from '../../src/services/degree/sheet/sheetFormat';

const entry = (
  source: 'completed' | 'transfer' | 'in_progress' | 'schedule',
  grade: string | null,
) => ({
  source,
  grade,
  code: 'CS 3013',
  title: 'Operating Systems',
});

describe('gradeLabel', () => {
  it('says IP and Sched. for the courses without a grade', () => {
    expect(gradeLabel(entry('in_progress', null))).toBe('IP');
    expect(gradeLabel(entry('schedule', null))).toBe('Sched.');
  });
  it('shows the letter for completed and transfer courses', () => {
    expect(gradeLabel(entry('completed', 'A'))).toBe('A');
    expect(gradeLabel(entry('transfer', 'L'))).toBe('L');
    expect(gradeLabel(entry('completed', null))).toBe('');
  });
});

describe('names', () => {
  it('names a slot with and without a hint or number', () => {
    expect(slotName({ n: '26', hint: 'CS 4000 or higher' })).toBe(
      'Slot 26 (CS 4000 or higher)',
    );
    expect(slotName({ n: '3', hint: null })).toBe('Slot 3');
    expect(slotName({ n: null, hint: null })).toBe('Extra slot');
  });

  it('puts the course and its status in a filled row', () => {
    expect(
      filledSlotName(
        { n: '26', hint: 'CS 4000 or higher' },
        entry('completed', 'A'),
      ),
    ).toBe(
      'Slot 26 (CS 4000 or higher): CS 3013, Operating Systems, completed, grade A',
    );
    expect(statusWords(entry('in_progress', null))).toBe('in progress');
  });

  it('words the mismatch warning', () => {
    expect(mismatchText({ n: '26', hint: 'CS 4000 or higher' })).toBe(
      'Slot 26 asks for CS 4000 or higher',
    );
  });
});

describe('sheetTitle', () => {
  it('uses the printed title', () => {
    expect(
      sheetTitle({
        title: 'COMPUTER SCIENCE MAJOR',
        program: 'Computer Science',
        concentration: null,
      }),
    ).toBe('COMPUTER SCIENCE MAJOR');
  });
  it('falls back to the program and concentration when none is printed', () => {
    expect(
      sheetTitle({ title: '', program: 'Policy Studies', concentration: null }),
    ).toBe('Policy Studies');
    expect(
      sheetTitle({
        title: ' ',
        program: 'Business',
        concentration: 'Analytics',
      }),
    ).toBe('Business w/ Analytics');
  });
});
