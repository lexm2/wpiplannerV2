import { test, expect, type Page } from './fixtures';
import { tutorialStepCount, waitForTutorialState } from './tutorialExpect';

/**
 * Guards every tutorial step's "Find Element" target, and that arriving at a
 * step puts the app in the state the step requires.
 *
 * Each step declares a CSS `selector`; the tutorial highlights it and the
 * "Find Element" button (animateFindDot) flies to it. If a selector goes stale
 * - e.g. a Svelte rewrite hashes a class or drops an id - the highlight silently
 * finds nothing. This test walks all registered tutorials end to end and asserts
 * that, for every step, the selector resolves to a visible element AND the
 * highlight SVG actually attaches (which also exercises the auto-reveal path for
 * targets past the course list's rendered window).
 *
 * The walk is driven through the live TutorialService on `window.services`
 * rather than by synthetic clicks, so every step is reached the way the box's
 * Next button reaches it: nothing but the tutorial's own state rule sets the
 * app up. After each advance the app is compared with `getRequiredState()`.
 */

interface StepResult {
  tutorial: string;
  index: number;
  title: string;
  selector: string;
  found: boolean;
  highlighted: boolean;
  aboutMarked: boolean;
  mismatches: string[];
}

async function currentStep(page: Page) {
  return page.evaluate(() => {
    const svc = window.services.tutorial?.service;
    if (!svc) throw new Error('The tutorial is not set up');
    const active = svc.getActiveTutorial();
    const step = svc.getCurrentStep();
    return active && step
      ? {
          tutorial: active.id,
          index: svc.getCurrentStepIndex(),
          title: step.title,
          selector: step.selector,
          about: step.about,
        }
      : null;
  });
}

async function targetReady(
  page: Page,
  selector: string,
): Promise<{ found: boolean; highlighted: boolean }> {
  return page.evaluate(async sel => {
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
    let found = false;
    let highlighted = false;
    for (let poll = 0; poll < 190; poll++) {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      found = !!r && r.width > 0 && r.height > 0;
      // The overlay is drawn inside the step's own target, so one left over
      // from an earlier step, or drawn around something else, does not count.
      highlighted =
        found &&
        !!document
          .querySelector(sel)
          ?.querySelector(':scope > .tutorial-highlight-svg');
      if (found && highlighted) break;
      await sleep(30);
    }
    return { found, highlighted };
  }, selector);
}

/** Only what the step describes has the solid outline, and only if it has one. */
async function aboutMarked(page: Page, about?: string): Promise<boolean> {
  return page.evaluate(async sel => {
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
    const correct = () => {
      const marked = [...document.querySelectorAll('[data-tutorial-about]')];
      if (!sel) return marked.length === 0;
      const el = document.querySelector(sel);
      const r = el?.getBoundingClientRect();
      return (
        marked.length === 1 &&
        marked[0] === el &&
        !!r &&
        r.width > 0 &&
        r.height > 0 &&
        getComputedStyle(el).outlineStyle === 'solid' &&
        !el.querySelector(':scope > .tutorial-highlight-svg')
      );
    };
    for (let poll = 0; poll < 190 && !correct(); poll++) await sleep(30);
    return correct();
  }, about ?? null);
}

test('every tutorial step highlights a real, visible element', async ({
  app,
  page,
}) => {
  // Accept any incidental native dialog so the walk never hangs.
  page.on('dialog', d => d.accept('Tutorial').catch(() => {}));

  // A returning visit, so the walk below is the only thing starting a tutorial.
  await app.open();

  const expectedSteps = await tutorialStepCount(page);

  // The wrapper start() runs sharedSetup (adds the TUT department + a tutorial
  // schedule). onComplete chains welcome -> filtering -> autoSchedule -> schedules,
  // so this single start walks all four tutorials.
  await page.evaluate(() => window.services.tutorial?.start('welcome'));

  const results: StepResult[] = [];
  let lastKey = '';
  for (let guard = 0; guard < expectedSteps + 20; guard++) {
    const step = await currentStep(page);
    if (!step) break;
    const key = `${step.tutorial}#${step.index}`;
    if (key !== lastKey) {
      const { found, highlighted } = await targetReady(page, step.selector);
      const marked = await aboutMarked(page, step.about);
      const mismatches = await waitForTutorialState(page);
      results.push({
        ...step,
        found,
        highlighted,
        aboutMarked: marked,
        mismatches,
      });
    }
    lastKey = key;

    await page.evaluate(() => window.services.tutorial?.service.nextStep());
    // The next step, or the end of the last tutorial, is in place by the time
    // nextStep returns; what follows polls for the app catching up.
    await expect
      .poll(async () => {
        const next = await currentStep(page);
        return next && `${next.tutorial}#${next.index}`;
      })
      .not.toBe(key);
  }

  expect(results.length).toBe(expectedSteps);

  const broken = results.filter(
    r =>
      !r.found || !r.highlighted || !r.aboutMarked || r.mismatches.length > 0,
  );
  const report = broken
    .map(
      r =>
        `  x ${r.tutorial}#${r.index} "${r.title}" -> ${r.selector}` +
        ` (found=${r.found}, highlighted=${r.highlighted}, aboutMarked=${r.aboutMarked})` +
        r.mismatches.map(m => `\n      ${m}`).join(''),
    )
    .join('\n');
  expect(
    broken,
    `Tutorial steps whose target could not be found/highlighted, or whose app state was wrong:\n${report}`,
  ).toEqual([]);
});
