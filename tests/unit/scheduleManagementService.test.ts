/**
 * ScheduleManagementService's name policy (rename rejects a clash, create and
 * duplicate uniquify, and all three trim and compare the same way), and an
 * exported schedule importing back into another one.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import type { ProfileStateManager } from '../../src/core/state/ProfileStateManager';
import { ScheduleManagementService } from '../../src/services/selection/ScheduleManagementService';
import { appState } from '../../src/core/state/appState.svelte';
import type { Course, Department } from '../../src/types/types';
import { fakeStorage, makeProfileStateManager } from './profileStateFixtures';

function makeService(): {
  sms: ScheduleManagementService;
  psm: ProfileStateManager;
} {
  const psm = makeProfileStateManager(fakeStorage().storage);
  return { sms: new ScheduleManagementService(psm), psm };
}

function names(): string[] {
  return appState.schedules.map(s => s.name);
}

beforeEach(() => {
  appState.schedules = [];
  appState.activeScheduleId = null;
});

describe('ScheduleManagementService names', () => {
  it('uniquifies a created name that clashes', async () => {
    const { sms } = makeService();
    await sms.initialize(); // creates "My Schedule"
    const result = await sms.createNewSchedule('  My Schedule ');
    expect(result.success).toBe(true);
    expect(result.schedule?.name).toBe('My Schedule (1)');
  });

  it('uniquifies a duplicate the same way', async () => {
    const { sms } = makeService();
    await sms.initialize();
    const [original] = appState.schedules;
    const first = await sms.duplicateSchedule(original.id, 'Copy');
    const second = await sms.duplicateSchedule(original.id, 'Copy ');
    expect(first.schedule?.name).toBe('Copy');
    expect(second.schedule?.name).toBe('Copy (1)');
  });

  it('rejects a rename onto another schedule’s name', async () => {
    const { sms } = makeService();
    await sms.initialize();
    const b = await sms.createNewSchedule('B');
    const result = await sms.renameSchedule(b.schedule!.id, ' My Schedule ');
    expect(result.success).toBe(false);
    expect(result.error).toContain('already exists');
    expect(names()).toEqual(['My Schedule', 'B']);
  });

  it('treats a rename to the current name as a no-op success', async () => {
    const { sms } = makeService();
    await sms.initialize();
    const [a] = appState.schedules;
    const result = await sms.renameSchedule(a.id, ' My Schedule ');
    expect(result.success).toBe(true);
    expect(names()).toEqual(['My Schedule']);
  });

  it('trims a rename and keeps case-distinct names apart', async () => {
    const { sms } = makeService();
    await sms.initialize();
    const [a] = appState.schedules;
    await sms.createNewSchedule('B');
    const result = await sms.renameSchedule(a.id, '  b  ');
    expect(result.success).toBe(true);
    expect(names()).toEqual(['b', 'B']);
  });

  it('rejects an empty name everywhere', async () => {
    const { sms } = makeService();
    await sms.initialize();
    const [a] = appState.schedules;
    expect((await sms.renameSchedule(a.id, '   ')).success).toBe(false);
    expect((await sms.createNewSchedule('   ')).success).toBe(false);
    expect((await sms.duplicateSchedule(a.id, '   ')).success).toBe(false);
  });
});

describe('ScheduleManagementService export and import', () => {
  const lecture = { crn: 4101, number: 'A01', computedTerm: 'A' };
  const course = {
    id: 'CS-1101-2026',
    departmentAbbr: 'CS',
    departmentName: 'Computer Science',
    number: '1101',
    name: 'Intro',
    minCredits: 3,
    maxCredits: 3,
    lectures: [
      { section: lecture, compatibleDiscussions: [], compatibleLabs: [] },
    ],
  } as unknown as Course;
  const catalog = [
    { abbreviation: 'CS', courses: [course] },
  ] as unknown as Department[];

  it('brings the exported courses and their sections back in another schedule', async () => {
    const { sms, psm } = makeService();
    await sms.initialize();
    psm.setCourseData(catalog);
    const source = psm.getActiveSchedule()!;
    psm.selectCourse(course);
    psm.setSelectedSection(course, lecture.number);
    const target = await sms.createNewSchedule('Target');

    const exported = await sms.exportSchedule(source.id);
    expect(exported.success).toBe(true);
    const result = await sms.importScheduleInto(
      target.schedule!.id,
      exported.data!,
    );

    expect(result.success).toBe(true);
    const imported = sms.getScheduleById(target.schedule!.id)!.selectedCourses;
    expect(imported.map(c => c.course.id)).toEqual([course.id]);
    expect(imported[0].selected.lecture?.crn).toBe(lecture.crn);
  });
});

describe('Workday schedule identity', () => {
  const name = 'Workday 2026-27';
  it('reuses the same target after a name collision and a rename', async () => {
    const { sms, psm } = makeService();
    await sms.initialize();
    psm.createScheduleFrom({
      name,
      year: 2025,
      selectedCourses: [],
      generatedSchedules: [],
    });
    const first = await sms.addImportedCourses('workday', name, 2026, []);
    const again = await sms.addImportedCourses('workday', name, 2026, []);
    expect(again.schedule?.id).toBe(first.schedule!.id);
    await sms.renameSchedule(first.schedule!.id, 'Junior year');
    const renamed = await sms.addImportedCourses('workday', name, 2026, []);
    expect(renamed.schedule?.id).toBe(first.schedule!.id);
    expect(renamed.schedule?.name).toBe('Junior year');
  });

  it('keeps a personal schedule with the same name and year separate', async () => {
    const { sms, psm } = makeService();
    await sms.initialize();
    const personal = psm.createScheduleFrom({
      name,
      year: 2026,
      selectedCourses: [],
      generatedSchedules: [],
    });
    const imported = await sms.addImportedCourses('workday', name, 2026, []);
    expect(imported.schedule?.id).not.toBe(personal.id);
    expect(imported.schedule?.name).toBe(name + ' (1)');
  });
});
