/** check_conflicts as text, and its structured data cut to match. */
import type { ConflictCheck } from '../../api/conflicts';
import { one, plural } from '../../api/text';
import { seatDataLine } from './shared';

/**
 * Conflict and busy lines check_conflicts lists, each, before a count: 100
 * CRNs against 20 all-day busy blocks would otherwise list thousands.
 */
const MAX_CONFLICT_LINES = 25;

/**
 * check_conflicts' structuredContent: the check, with its conflict and busy
 * lists cut where the text cuts them and the counts left out in `notListed`.
 * HTTP sends them all.
 */
export function conflictData(check: ConflictCheck) {
  return {
    ...check,
    conflicts: check.conflicts.slice(0, MAX_CONFLICT_LINES),
    busyConflicts: check.busyConflicts.slice(0, MAX_CONFLICT_LINES),
    notListed: {
      conflicts: Math.max(0, check.conflicts.length - MAX_CONFLICT_LINES),
      busyConflicts: Math.max(
        0,
        check.busyConflicts.length - MAX_CONFLICT_LINES,
      ),
    },
  };
}

export function renderConflicts(check: ConflictCheck): string {
  const lines: string[] = [];
  if (check.duplicates.length) {
    lines.push(
      `CRN ${check.duplicates.join(', ')} given more than once; checked once.`,
    );
  }
  const name = (s: ConflictCheck['conflicts'][number]['a']) =>
    `${s.courses.join('/')} ${s.section} (CRN ${s.crn}, ${s.term})`;
  for (const { a, b, overlaps } of check.conflicts.slice(
    0,
    MAX_CONFLICT_LINES,
  )) {
    const when = overlaps.length
      ? `: both meet ${overlaps.map(o => `${o.days.join('')} ${o.start}-${o.end}`).join(', ')}`
      : '';
    lines.push(`CONFLICT ${name(a)} and ${name(b)}${when}.`);
  }
  const moreConflicts = check.conflicts.length - MAX_CONFLICT_LINES;
  if (moreConflicts > 0) {
    lines.push(
      `+${plural(moreConflicts, 'more conflicting pair')} not listed; check fewer CRNs at a time to see them.`,
    );
  }
  const band = (o: { days: string[]; start: string; end: string }) =>
    `${o.days.join(',')} ${o.start}-${o.end}`;
  for (const { section, busy, overlaps } of check.busyConflicts.slice(
    0,
    MAX_CONFLICT_LINES,
  )) {
    const what = busy.label ? `"${busy.label}" (${band(busy)})` : band(busy);
    lines.push(
      `BUSY ${name(section)} meets during ${what}: ${overlaps.map(band).join(', ')}.`,
    );
  }
  const moreBusy = check.busyConflicts.length - MAX_CONFLICT_LINES;
  if (moreBusy > 0) {
    lines.push(
      `+${plural(moreBusy, 'more section and busy-time overlap')} not listed.`,
    );
  }
  for (const issue of check.issues) {
    lines.push(
      `${issue.severity === 'error' ? 'PROBLEM' : 'Note'}: ${issue.message}`,
    );
  }

  const errors = check.issues.filter(i => i.severity === 'error').length;
  const n = check.checked.length;
  const pairs =
    n === 0
      ? 'No known sections to compare.'
      : n < 2
        ? 'One section, so no times to compare.'
        : check.conflicts.length
          ? `${plural(check.conflicts.length, 'time conflict')} among ${n} sections; other pairs fit.`
          : `No time conflicts among these ${n} sections.`;
  const busySections = new Set(check.busyConflicts.map(b => b.section.crn))
    .size;
  const busy =
    check.busyBlocks === 0 || n === 0
      ? ''
      : busySections
        ? `${plural(busySections, 'section')} ${one(busySections, 'meets', 'meet')} during your busy times.`
        : 'None meets during your busy times.';
  const times = [pairs, busy].filter(Boolean).join(' ');
  const missing = check.issues.some(i => i.kind === 'missingCompanion');
  const verdict = errors
    ? `${plural(errors, 'problem')} to fix before registering.`
    : check.conflicts.length || check.busyConflicts.length
      ? ''
      : missing
        ? 'Not a complete set yet: add the labs or discussions noted.'
        : 'No time conflicts or section problems found; prerequisites and eligibility are not checked.';
  lines.push([times, verdict].filter(Boolean).join(' '));
  if (n > 0) {
    lines.push(
      seatDataLine(
        check,
        check.issues.some(i => i.kind === 'lowSeats'),
      ),
    );
  }
  return lines.join('\n');
}
