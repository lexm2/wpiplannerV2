import { wizardState } from './wizardState.svelte';
import { tutorialOverlayState } from './tutorial/tutorialOverlayState.svelte';

/**
 * History would rewrite the schedule behind the open section wizard, or the one
 * a tutorial step is built on (its Back button is the way to undo there). Every
 * undo and redo surface asks here so none can forget a term.
 */
export function historyFrozen(): boolean {
  return wizardState.isOpen || !!tutorialOverlayState.step;
}
