/**
 * The To place rail's groups: why each entry is waiting, in the order the
 * rail lists them. Pure, so the rail and the phone's list share one grouping.
 */
import type { SheetFill } from './fillSheet';

type RailItem = SheetFill['rail'][number];

export type RailGroupId = 'schedule' | 'no_slot' | 'pinned' | 'not_counted';

export interface RailGroup {
  id: RailGroupId;
  label: string;
  /** One line saying why they are here, when that is not obvious. */
  note: string | null;
  items: RailItem[];
}

const GROUPS: Omit<RailGroup, 'items'>[] = [
  { id: 'schedule', label: 'From your schedule', note: null },
  {
    id: 'no_slot',
    label: 'No open slot',
    note: 'Every slot these could fill is taken. Move one to make room.',
  },
  {
    id: 'pinned',
    label: 'Set aside by you',
    note: 'Workday placed these; you moved them back here.',
  },
  {
    id: 'not_counted',
    label: 'Not counted toward a requirement',
    note: "Workday doesn't count these toward a requirement. Place one if you think it should count.",
  },
];

function groupOf({ entry, reason }: RailItem): RailGroupId {
  // A schedule entry has no Workday placement to set aside.
  if (reason === 'schedule' || entry.source === 'schedule') return 'schedule';
  if (reason === 'no_slot') return 'no_slot';
  if (reason === 'pinned') return 'pinned';
  return 'not_counted';
}

/**
 * The non-empty groups, plus `keep` even when empty, in rail order; entries
 * keep their fill order within a group.
 */
export function groupRail(
  rail: readonly RailItem[],
  keep?: RailGroupId,
): RailGroup[] {
  const byId = new Map<RailGroupId, RailItem[]>();
  for (const item of rail) {
    const id = groupOf(item);
    const list = byId.get(id);
    if (list) list.push(item);
    else byId.set(id, [item]);
  }
  return GROUPS.flatMap(group => {
    const items = byId.get(group.id);
    return items || group.id === keep ? [{ ...group, items: items ?? [] }] : [];
  });
}
