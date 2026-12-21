/** get_catalog_info and list_departments as text. */
import type { catalogMeta, listDepartments } from '../../api/lookup';
import type { TermLetter, TermNow, YearInfo } from '../../api/calendar';
import { termPhase, yearLabel } from '../../api/calendar';
import { one, plural } from '../../api/text';
import { QUARTERS, TERMS } from '../../utils/typeGuards';

function termNowText(now: TermNow, today: string): string {
  if (now.term) return `Today is ${today}, in ${now.term} term.`;
  const parts = [`Today is ${today}, between terms`];
  if (now.previous)
    parts.push(`${now.previous.term} ended ${now.previous.end}`);
  if (now.next) parts.push(`${now.next.term} starts ${now.next.start}`);
  return `${parts.join('; ')}.`;
}

export function renderCatalogInfo(
  meta: ReturnType<typeof catalogMeta>,
): string {
  const lines = [
    termNowText(meta.currentTerm, meta.today),
    `Current academic year: ${meta.currentAcademicYear} (${yearLabel(meta.currentAcademicYear)}), the only one with schedules (sections, times, CRNs).`,
    `Data last changed ${meta.dataAsOf ?? 'at an unknown time'}${meta.dataAgeDays === null ? '' : ` (${plural(meta.dataAgeDays, 'day')} ago)`}; seat counts are as of then. The date stays while WPI's data is unchanged.`,
    `Years: ${meta.years
      .map(
        y =>
          `${y.year} = ${yearLabel(y.year)} ${y.status}, ${plural(y.courseCount, 'course')}`,
      )
      .join('; ')}.`,
  ];
  for (const [year, dates] of Object.entries(meta.termDates)) {
    const state = (k: TermLetter) =>
      ({ ended: ' (ended)', inProgress: ' (in progress)', upcoming: '' })[
        termPhase(dates[k], meta.today)
      ];
    const t = (k: TermLetter) =>
      `${k} ${dates[k].start} to ${dates[k].end}${state(k)}`;
    lines.push(
      `${yearLabel(Number(year))} terms: ${QUARTERS.map(t).join(', ')}. Semesters: F (fall, A+B) ${dates.F.start} to ${dates.F.end}${state('F')}; S (spring, C+D) ${dates.S.start} to ${dates.S.end}${state('S')}.`,
    );
    const running = TERMS.filter(
      k => termPhase(dates[k], meta.today) === 'inProgress',
    );
    if (running.length) {
      lines.push(
        `${running.join(' and ')} ${one(running.length, 'is', 'are')} in progress: adding a section late may need instructor or registrar approval.`,
      );
    }
  }
  lines.push(
    `Degree attributes in ${yearLabel(meta.currentAcademicYear)} (course counts), for filters.degreeAttribute: ${meta.degreeAttributes
      .map(a => `${a.name} (${a.courseCount})`)
      .join('; ')}.`,
    'Degree attribute tags are incomplete in the catalog data: a course without one may still count toward a requirement. Check the degree audit or an academic advisor.',
    `Delivery modes, for filters.deliveryMode: ${meta.deliveryModes.join(', ')}.`,
  );
  return lines.join('\n');
}

// --- list_departments -------------------------------------------------------

/** The departments of one year (its status given), or of every year (null). */
export function renderDepartments(
  departments: ReturnType<typeof listDepartments>,
  year: YearInfo | null,
): string {
  const lines: string[] = [];
  if (!year) lines.push('Departments in any year:');
  else {
    lines.push(`Departments with courses in ${yearLabel(year.year)}:`);
    if (year.status === 'not yet published') {
      lines.push(
        `${yearLabel(year.year)} is not published yet; these are only early entries (${plural(year.courseCount, 'course')}).`,
      );
    }
  }
  lines.push(...departments.map(d => `${d.abbr} ${d.name} (${d.courseCount})`));
  return lines.join('\n');
}
