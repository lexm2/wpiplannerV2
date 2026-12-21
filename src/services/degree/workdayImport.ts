import type { StudentRecord } from '../../types/degree';
import type { ScheduleManagementService } from '../selection/ScheduleManagementService';
import { yearLabel } from '../../utils/yearLabel';
import { unpicked, type WorkdayYear } from './workdaySchedule';

/** What an import did with one academic year's courses. */
export interface WorkdayScheduleResult {
  year: number;
  /** The schedule the courses are in; null when there were none to put in one. */
  name: string | null;
  isNew: boolean;
  active: boolean;
  added: number;
  /** Of those added, the ones that still need their sections chosen. */
  unpicked: string[];
  /** Codes the year's catalog doesn't have. */
  missing: string[];
}

export async function readWorkdayFile(file: File): Promise<StudentRecord> {
  const [{ readSheet }, { parseAcademicProgress }, buffer] = await Promise.all([
    import('./xlsxReader'),
    import('./academicProgressParser'),
    file.arrayBuffer(),
  ]);
  const record = parseAcademicProgress(readSheet(buffer));
  if (!record.requirements.length)
    throw new Error(
      'No degree requirements found - is this a "View My Academic Progress" export?',
    );
  return record;
}

/** Years arrive oldest first. Only activate after all shared schedule edits finish. */
export async function applyWorkdaySchedules(
  schedules: ScheduleManagementService,
  years: WorkdayYear[],
  openNewest: boolean,
): Promise<WorkdayScheduleResult[]> {
  const results: (Omit<WorkdayScheduleResult, 'active'> & {
    scheduleId?: string;
  })[] = [];
  const failures: string[] = [];
  let newest: { id: string; name: string } | undefined;
  for (const { year, courses, missing } of years) {
    const saved = courses.length
      ? await schedules.addImportedCourses(
          'workday',
          'Workday ' + yearLabel(year),
          year,
          courses,
        )
      : null;
    if (saved && (!saved.success || !saved.schedule)) {
      failures.push(
        `Could not add courses to the ${yearLabel(year)} schedule: ${saved.error ?? 'unknown error'}.`,
      );
      continue;
    }
    if (saved?.schedule) newest = saved.schedule;
    results.push({
      year,
      missing,
      name: saved?.schedule?.name ?? null,
      isNew: saved?.isNew ?? false,
      scheduleId: saved?.schedule?.id,
      added: saved?.added.length ?? 0,
      unpicked: unpicked(saved?.added ?? []),
    });
  }
  if (openNewest && newest && schedules.getActiveScheduleId() !== newest.id) {
    const activated = await schedules.setActiveSchedule(newest.id);
    if (!activated.success)
      failures.push(
        `Could not open "${newest.name}": ${activated.error ?? 'unknown error'}.`,
      );
  }
  if (failures.length)
    throw new Error(`Your degree record was saved. ${failures.join(' ')}`);
  const activeId = schedules.getActiveScheduleId();
  return results.map(({ scheduleId, ...year }) => ({
    ...year,
    active: scheduleId === activeId,
  }));
}
