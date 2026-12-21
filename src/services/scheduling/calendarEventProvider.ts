import { appState } from '../../core/state/appState.svelte';
import { AcademicTerm, EventType } from '../../types/schedule';
import type { LocalCalendarEvent, WeeklyTimeSlot } from '../../types/schedule';

/** Only visible recurring events block time; one-time events block nothing. */
function blocksTime(event: LocalCalendarEvent): boolean {
  return event.visible && event.eventType !== EventType.ONE_TIME;
}

/**
 * The active schedule's recurring events as blocked weekly slots, for the
 * auto-scheduler and the conflict filter.
 *
 * Reads the `appState.activeSchedule` rune directly. These are on-demand
 * functions called while generating or filtering; reading the `$derived` here
 * returns its current value (no reactive tracking).
 */
export function calendarBlockedSlots(): WeeklyTimeSlot[] {
  const localEvents = appState.activeSchedule?.localEvents;
  if (!localEvents) return [];

  const blockedTimes: WeeklyTimeSlot[] = [];
  for (const event of localEvents.filter(blocksTime)) {
    const days = event.days || [];
    const terms = event.terms || [AcademicTerm.ALL];

    for (const term of terms) {
      const academicTerm = term;
      for (const day of days) {
        blockedTimes.push({
          id: `${event.id}-${term}-${day}`,
          day,
          startTime: event.startTime,
          endTime: event.endTime,
          term: academicTerm,
        });
      }
    }
  }

  return blockedTimes;
}

/** How many events block time right now. */
export function blockingEventCount(): number {
  return (appState.activeSchedule?.localEvents || []).filter(blocksTime).length;
}
