/** "2027-28" for 2027, the fall an academic year starts in. */
export function yearLabel(year: number): string {
  return `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
}
