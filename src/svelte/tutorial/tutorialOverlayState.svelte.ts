import type { ResolvedStep } from '../../types/tutorial';

/**
 * Reactive home for the tutorial overlay's current step.
 *
 * TutorialService (a plain service) writes these as it applies/advances/ends a
 * step, exactly as ProfileStateManager writes appState. FloatingTextBox reads
 * them to render the floating box. `step === null` means no tutorial is active.
 */
class TutorialOverlayState {
  step = $state.raw<ResolvedStep | null>(null);
  // The element outside the popup that the service has actually revealed.
  // A menu can replace its trigger without advancing the step.
  target = $state.raw<Element | null>(null);
  index = $state(0);
  total = $state(0);

  set(step: ResolvedStep | null, index: number, total: number): void {
    this.step = step;
    this.index = index;
    this.total = total;
  }
}

export const tutorialOverlayState = new TutorialOverlayState();
