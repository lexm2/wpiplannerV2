/** generate_schedules as text. */
import type { GeneratedSchedule, ScheduleSet } from '../../api/autoSchedule';
import { yearLabel } from '../../api/calendar';
import { plural } from '../../api/text';
import { seatDataLine, MEMBERSHIP_NOTE, briefLine } from './shared';

type Preferences = ScheduleSet['preferences'];

/** The preferences that are on, as the ranking line names them. */
function rankingCriteria(p: Preferences): string[] {
  const on = (c: { importance: string }) => c.importance !== 'off';
  const level = (c: { importance: string }) => `(${c.importance})`;
  const parts: string[] = [];
  if (on(p.earlyClasses)) {
    parts.push(
      `no classes before ${p.earlyClasses.before} ${level(p.earlyClasses)}`,
    );
  }
  if (on(p.lateClasses)) {
    parts.push(
      `no classes after ${p.lateClasses.after} ${level(p.lateClasses)}`,
    );
  }
  if (on(p.gaps)) {
    const { min, max } = p.gaps;
    const wanted = [
      min > 0 && `at least ${min} min between classes`,
      max > 0 && `idle time up to ${max} min`,
    ].filter(Boolean);
    parts.push(
      `${wanted.join(', ') || 'least idle time between classes'} ${level(p.gaps)}`,
    );
  }
  if (on(p.lunch)) {
    const { minutes, from, to } = p.lunch;
    parts.push(`${minutes} free min for lunch ${from}-${to} ${level(p.lunch)}`);
  }
  if (on(p.fewerDays)) parts.push(`fewest class days ${level(p.fewerDays)}`);
  if (on(p.freeDays)) {
    parts.push(`${p.freeDays.days.join('')} kept free ${level(p.freeDays)}`);
  }
  if (on(p.termBalance)) {
    parts.push(`three courses per term ${level(p.termBalance)}`);
  }
  if (on(p.openSeats)) parts.push(`open seats ${level(p.openSeats)}`);
  if (on(p.instructorRating)) {
    parts.push(`better-rated instructors ${level(p.instructorRating)}`);
  }
  return parts;
}

function scheduleLines(schedule: GeneratedSchedule): string[] {
  const lines = [`#${schedule.rank}: CRNs ${schedule.crns.join(', ')}`];
  for (const q of schedule.quarters) {
    lines.push(
      `  ${q.quarter}${q.endedOn ? ` (ended ${q.endedOn})` : ''}: ${q.days.join('')}, ${q.earliestStart}-${q.latestEnd}, ${plural(q.idleMinutes, 'idle minute')}`,
    );
  }
  for (const course of schedule.courses) {
    for (const s of course.sections) {
      lines.push(
        `  ${course.code} ${s.kind === 'standaloneLab' ? 'lab' : s.kind}: ${briefLine(s, true)}`,
      );
    }
  }
  return lines;
}

export function renderSchedules(set: ScheduleSet): string {
  const criteria = rankingCriteria(set.preferences);
  const lines = [
    criteria.length
      ? `Ranked best first by: ${criteria.join('; ')}. Preferences only order schedules; none rules one out.`
      : 'No ranking preferences are on: schedules are in the order found.',
  ];
  const { count, capped, cutShort } = set.found;
  lines.push(
    count === 0
      ? `No schedule found for ${yearLabel(set.year)}.`
      : `${plural(count, 'schedule')} found${capped || cutShort ? ` (search ${cutShort ? 'cut short' : 'cap reached'}; better ones may exist)` : ''} for ${yearLabel(set.year)}; ${set.schedules.length < count ? `showing the best ${set.schedules.length}` : 'all shown'}.`,
  );
  for (const schedule of set.schedules) {
    lines.push('', ...scheduleLines(schedule));
  }
  if (set.notices.length)
    lines.push('', ...set.notices.map(n => `Note: ${n.message}`));
  if (
    set.schedules.some(s =>
      s.courses.some(c => c.sections.some(x => x.uncapped)),
    )
  ) {
    lines.push('', MEMBERSHIP_NOTE);
  }
  if (set.schedules.length) {
    lines.push(
      '',
      'Run check_conflicts on the chosen CRNs before relying on one, then register in WPI Workday with those CRNs.',
      seatDataLine(set, false),
    );
  }
  return lines.join('\n');
}
