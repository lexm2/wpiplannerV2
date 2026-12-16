import { MediaQuery } from 'svelte/reactivity';
import { DeviceDetection } from '../utils/deviceDetection';

/**
 * The phone layout, for markup that differs there and not just its styling.
 * The same 560px as every phone rule in the CSS, so the two never disagree.
 */
export const phoneLayout = new MediaQuery('(max-width: 560px)');

/**
 * Whether the interactive tutorials can run. They are built around the desktop
 * layout, so a phone gets none: the narrow layout, or a phone user agent (a
 * phone in landscape is wider than 560px). Reactive through phoneLayout.
 */
export function tutorialsAvailable(): boolean {
  return !(phoneLayout.current || DeviceDetection.isMobilePhone());
}

/**
 * Below 992px the Degree page has no room for its course list as a column, so
 * from there down the list is a strip under the sheet.
 */
export const listStacked = new MediaQuery('(max-width: 991px)');

/**
 * The header folds Schedules, theme and undo/redo into the gear menu here.
 * The same query as header.css, in em so a larger default text size collapses
 * it earlier (1250px at 16px).
 */
export const headerCollapsed = new MediaQuery('(max-width: 78.125em)');
