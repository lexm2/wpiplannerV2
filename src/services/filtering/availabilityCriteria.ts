import type { FilterService } from './FilterService';
import type {
  AvailabilityFilterCriteria,
  ConflictCriteria,
} from '../../types/filters';

/**
 * The availability and period-conflict filters are edited from two sections of
 * the filter panel (the always-visible essentials and the "More filters"
 * details), so their criteria are read and written here once.
 */

export interface AvailabilityState {
  availableOnly: boolean;
  minAvailable: number | undefined;
  avoidConflicts: boolean;
  hasCalendarEvents: boolean;
  semesterSpans: boolean;
}

export function readAvailability(
  filterService: FilterService,
): AvailabilityState {
  const avail =
    filterService.getCriteria<AvailabilityFilterCriteria>('availability');
  const conflict =
    filterService.getCriteria<ConflictCriteria>('periodConflict');
  return {
    availableOnly: avail?.availableOnly ?? false,
    minAvailable: avail?.minAvailable,
    avoidConflicts: conflict?.avoidConflicts ?? false,
    hasCalendarEvents: conflict?.avoidCalendarEvents ?? false,
    // Unset means on: F conflicts with A and B, S with C and D.
    semesterSpans: conflict?.semesterSpansQuarters ?? true,
  };
}

export function writeAvailability(
  filterService: FilterService,
  availableOnly: boolean,
  minAvailable: number | undefined,
): void {
  if (availableOnly || minAvailable) {
    filterService.addFilter('availability', {
      availableOnly,
      minAvailable: minAvailable || undefined,
    });
  } else {
    filterService.removeFilter('availability');
  }
}

/**
 * Turns hiding sections that clash with the selection, or with calendar
 * events, on or off. Only the flags are stored: ConflictFilter reads the
 * selection and the events when it runs, so a copy of them can never go stale.
 */
export function setConflictFlags(
  filterService: FilterService,
  patch: { avoidConflicts?: boolean; avoidCalendarEvents?: boolean },
): void {
  const conflict =
    filterService.getCriteria<ConflictCriteria>('periodConflict');
  const criteria = {
    avoidConflicts: patch.avoidConflicts ?? conflict?.avoidConflicts ?? false,
    blockedSlots: conflict?.blockedSlots ?? [],
    semesterSpansQuarters: conflict?.semesterSpansQuarters ?? true,
    avoidCalendarEvents:
      patch.avoidCalendarEvents ?? conflict?.avoidCalendarEvents ?? false,
  };
  if (
    criteria.avoidConflicts ||
    criteria.avoidCalendarEvents ||
    criteria.blockedSlots.length > 0
  ) {
    filterService.addFilter('periodConflict', criteria);
  } else {
    filterService.removeFilter('periodConflict');
  }
}

export function setSemesterSpans(
  filterService: FilterService,
  checked: boolean,
): void {
  const conflict =
    filterService.getCriteria<ConflictCriteria>('periodConflict');
  if (!conflict) return;
  filterService.addFilter('periodConflict', {
    ...conflict,
    semesterSpansQuarters: checked,
  });
}
