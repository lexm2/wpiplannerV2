import type { SchedulePreferences } from '../../types/schedule';

/** Apply this tab's edits since the last shared snapshot to the latest stored
 * preferences. Bookmarks are independent edits, including removals. */
export function mergePreferences(
  before: SchedulePreferences,
  local: SchedulePreferences,
  remote: SchedulePreferences,
): SchedulePreferences {
  if (local === before) return remote;
  const merged = { ...remote };
  if (local.theme !== before.theme) merged.theme = local.theme;
  if (local.autoSchedule !== before.autoSchedule)
    merged.autoSchedule = local.autoSchedule;
  if (local.avoidCalendarEvents !== before.avoidCalendarEvents)
    merged.avoidCalendarEvents = local.avoidCalendarEvents;
  if (local.bookmarkedCourseIds !== before.bookmarkedCourseIds) {
    const original = new Set(before.bookmarkedCourseIds);
    const current = new Set(local.bookmarkedCourseIds);
    const bookmarks = new Set(remote.bookmarkedCourseIds);
    for (const id of original) if (!current.has(id)) bookmarks.delete(id);
    for (const id of current) if (!original.has(id)) bookmarks.add(id);
    merged.bookmarkedCourseIds = [...bookmarks];
  }
  return merged;
}
