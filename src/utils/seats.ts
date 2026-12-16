/**
 * The capacity Workday gives a section with no enrollment limit: varsity
 * and club teams (WPE 2001, WPE 1211 S06) and music ensembles (MU 2401).
 * Their "999 seats" are not seats, so no total counts them.
 */
const UNCAPPED_SEATS = 999;

/** A section without a real seat cap; see UNCAPPED_SEATS. */
export const isUncapped = (s: { seats: number }) => s.seats >= UNCAPPED_SEATS;

export type SeatStatus = 'open' | 'full' | 'interest';

/**
 * The seats a set of sections has between them. An interest list has zero
 * seats but says nothing about capacity, so it never makes a set full; a set
 * of nothing else is 'interest'.
 */
export function seatStatus(
  sections: readonly { seatsAvailable: number; isInterestList?: boolean }[],
): SeatStatus {
  let status: SeatStatus = 'interest';
  for (const section of sections) {
    if (section.isInterestList) continue;
    if (section.seatsAvailable > 0) return 'open';
    status = 'full';
  }
  return status;
}
