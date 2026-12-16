import { expect, type App, type Page } from './fixtures';
import {
  DEFAULT_RANKING_PREFERENCES,
  type RankingPreferences,
} from '../../src/services/scheduling/rankingPreferences';
import type {
  ConflictCriteria,
  SearchTextFilterCriteria,
  TermFilterCriteria,
} from '../../src/types/filters';

/**
 * The app against what the running tutorial step says it must be. Both come
 * from the page: `getRequiredState()` is the tutorial's own claim (its start
 * plus every earlier step's effect), the rest is read from the real services
 * and DOM. Used after every advance, so a step can never sit on a wrong app.
 */

interface Picks {
  lecture?: string;
  discussion?: string;
  lab?: string;
}

interface RequiredState {
  page: string;
  wizard: { courseId: string; step: string } | null;
  modal: string | null;
  courses: Record<string, Picks>;
  filters: Record<string, unknown>;
  ranking: Record<string, string>;
  viewing: string | null;
  generated: boolean;
}

interface Actual {
  page: string;
  courses: Record<string, Picks>;
  filters: Array<{ id: string; criteria: unknown }>;
  modals: string[];
  wizard: { open: boolean; step: string | null };
  ranking: RankingPreferences;
  viewing: string | null;
  generated: boolean;
}

const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );

/** Everything that differs, in words; empty when the app is as required. */
async function appMismatches(page: Page): Promise<string[]> {
  const read = await page.evaluate(() => {
    const services = window.services;
    if (!services.tutorial) throw new Error('The tutorial is not set up');
    const required: RequiredState | null =
      services.tutorial.service.getRequiredState();
    if (!required) return null;

    const courses: Record<string, Picks> = {};
    for (const sc of services.courseSelectionService.getSelectedCourses()) {
      courses[sc.course.id] = {
        lecture: sc.selected.lecture?.number,
        discussion: sc.selected.discussion?.number,
        lab: sc.selected.lab?.number,
      };
    }
    const wizardStep = [...document.querySelectorAll('[data-step]')].find(
      el => el.tagName !== 'BUTTON',
    );
    const status = document.querySelector('.schedule-result-status');
    const actual: Actual = {
      page: document.querySelector('#schedule-tab.active')
        ? 'schedule'
        : document.querySelector('#planner-tab.active')
          ? 'planner'
          : 'other',
      courses,
      filters: services.filterService.getActiveFilters().map(f => ({
        id: f.id,
        criteria: JSON.parse(JSON.stringify(f.criteria)),
      })),
      modals: [...document.querySelectorAll('[data-modal-type]')]
        .map(el => el.getAttribute('data-modal-type') ?? '')
        .filter(type => !type.startsWith('drawer-')),
      wizard: {
        open: !!wizardStep,
        step: wizardStep?.getAttribute('data-step') ?? null,
      },
      ranking: JSON.parse(JSON.stringify(window.appView.ranking)),
      viewing: window.appView.viewedCourseId,
      generated: !!status && !(status as HTMLElement).hidden,
    };
    return { required, actual };
  });
  if (!read) return [];
  const { required, actual } = read;
  const out: string[] = [];

  if (actual.page !== required.page) {
    out.push(`page is ${actual.page}, required ${required.page}`);
  }

  const wantedIds = Object.keys(required.courses).sort();
  const haveIds = Object.keys(actual.courses).sort();
  if (canonical(wantedIds) !== canonical(haveIds)) {
    out.push(
      `selected courses ${haveIds.join(',')}, required ${wantedIds.join(',')}`,
    );
  } else if (!required.generated) {
    // A generated schedule's sections are the generator's, so only
    // membership is the state then.
    for (const id of wantedIds) {
      const want = required.courses[id];
      const have = actual.courses[id];
      for (const kind of ['lecture', 'discussion', 'lab'] as const) {
        if (want[kind] !== have[kind]) {
          out.push(`${id} ${kind} is ${have[kind]}, required ${want[kind]}`);
        }
      }
    }
  }

  // The schedule owns its year; the app itself drops department on the
  // schedule page.
  const wantedFilters = new Map(Object.entries(required.filters));
  if (required.page === 'planner') {
    wantedFilters.set('department', { departments: ['TUT'] });
  }
  const haveFilters = new Map(
    actual.filters
      .filter(f => f.id !== 'academicYear')
      .filter(f => required.page === 'planner' || f.id !== 'department')
      .map(f => [f.id, f.criteria] as const),
  );
  if (required.page !== 'planner') wantedFilters.delete('department');
  for (const id of new Set([...wantedFilters.keys(), ...haveFilters.keys()])) {
    const want = wantedFilters.get(id);
    const have = haveFilters.get(id);
    if (canonical(want) !== canonical(have)) {
      out.push(
        `filter ${id} is ${canonical(have)}, required ${canonical(want)}`,
      );
    }
  }

  const open = actual.modals;
  const modalOk =
    required.modal === null
      ? open.length === 0
      : open.length === 1 && open[0] === required.modal;
  if (!modalOk) {
    out.push(`modals open [${open.join(',')}], required ${required.modal}`);
  }

  if (required.wizard) {
    if (!actual.wizard.open || actual.wizard.step !== required.wizard.step) {
      out.push(
        `wizard is ${actual.wizard.open ? actual.wizard.step : 'closed'}, required ${required.wizard.step}`,
      );
    }
  } else if (actual.wizard.open) {
    out.push(`wizard is open on ${actual.wizard.step}, required closed`);
  }

  for (const key of Object.keys(DEFAULT_RANKING_PREFERENCES) as Array<
    keyof RankingPreferences
  >) {
    const want =
      required.ranking[key] ?? DEFAULT_RANKING_PREFERENCES[key].importance;
    if (actual.ranking[key].importance !== want) {
      out.push(
        `ranking ${key} is ${actual.ranking[key].importance}, required ${want}`,
      );
    }
  }

  if (actual.viewing !== required.viewing) {
    out.push(`viewing ${actual.viewing}, required ${required.viewing}`);
  }

  if (actual.generated !== required.generated) {
    out.push(
      `generated schedule showing is ${actual.generated}, required ${required.generated}`,
    );
  }
  return out;
}

/**
 * Polls until the app matches the required state; returns what still differs
 * when time runs out (empty when it matched).
 */
export async function waitForTutorialState(
  page: Page,
  timeout = 10_000,
): Promise<string[]> {
  const deadline = Date.now() + timeout;
  let mismatches = await appMismatches(page);
  while (mismatches.length > 0 && Date.now() < deadline) {
    await page.waitForTimeout(25);
    mismatches = await appMismatches(page);
  }
  return mismatches;
}

/** Waits for the app to settle into the required state, or fails with why not. */
export async function expectAppMatchesTutorial(
  page: Page,
  timeout = 10_000,
): Promise<void> {
  expect(
    await waitForTutorialState(page, timeout),
    'the app should be in the state the tutorial step requires',
  ).toEqual([]);
}

/** How many steps all the registered tutorials have between them. */
export function tutorialStepCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const { tutorial } = window.services;
    if (!tutorial) throw new Error('The tutorial is not set up');
    return tutorial.tutorials.reduce((n, t) => n + t.steps.length, 0);
  });
}

/** The running tutorial step, as the service reports it at this window width. */
export interface StepInfo {
  tutorial: string;
  index: number;
  total: number;
  title: string;
  selector: string;
  waitFor: string;
  via?: string;
  about?: string;
}

/** The running step, or null once the last tutorial is over. */
export function currentStep(page: Page): Promise<StepInfo | null> {
  return page.evaluate(() => {
    const svc = window.services.tutorial?.service;
    if (!svc) throw new Error('The tutorial is not set up');
    const active = svc.getActiveTutorial();
    const step = svc.getCurrentStep();
    return active && step
      ? {
          tutorial: active.id,
          index: svc.getCurrentStepIndex(),
          total: active.steps.length,
          title: step.title,
          selector: step.selector,
          waitFor: step.waitFor,
          via: step.via,
          about: step.about,
        }
      : null;
  });
}

/** `welcome#2`, or `done` once no tutorial is running. */
export const stepKey = (step: StepInfo | null): string =>
  step ? `${step.tutorial}#${step.index}` : 'done';

export async function expectStep(page: Page, key: string): Promise<void> {
  await expect.poll(async () => stepKey(await currentStep(page))).toBe(key);
}

/** Do what the step asks: click its target (Next, where it only explains). */
export async function doStep(page: Page): Promise<void> {
  const step = await currentStep(page);
  if (!step) throw new Error('No tutorial step is running');
  await page.locator(step.selector).first().click();
  await expect
    .poll(async () => stepKey(await currentStep(page)))
    .not.toBe(stepKey(step));
}

export async function walkTo(page: Page, key: string): Promise<void> {
  for (let i = 0; i < 40; i++) {
    if (stepKey(await currentStep(page)) === key) return;
    await doStep(page);
  }
  throw new Error(`never reached ${key}`);
}

export const SKIP = '[data-tutorial-skip]';
export const NEXT = '[data-tutorial-next]';
export const FIND = '[data-tutorial-find]';
export const LOST = '[data-tutorial-lost]';

// A step re-checks where its target is at 300 and 800 ms after it lands
// (TutorialService.revealAndSettle); this is past the last of them.
export const SETTLE_MS = 900;

/** First visit: the welcome tutorial starts by itself. */
export async function firstVisit(app: App, page: Page): Promise<void> {
  await app.open({ firstVisit: true });
  await expect(page.locator(SKIP)).toBeVisible();
}

/** A returning student with a schedule of their own holding a real course. */
export async function returningStudent(app: App, page: Page): Promise<void> {
  await app.open();
  await page.evaluate(async () => {
    const s = window.services;
    await s.scheduleManagementService.createNewSchedule('My Real Plan');
    const course = s.courseDataService
      .getAllDepartments()
      .find(d => d.abbreviation === 'CS')
      ?.courses.find(c => c.lectures?.length);
    if (!course) throw new Error('CS has no course with a lecture');
    await s.courseSelectionService.selectCourse(course);
  });
}

export async function startFromMenu(page: Page, id: string): Promise<void> {
  await page.click('#settings-menu-btn');
  await page.click('#tutorials-btn');
  await page.click(`[data-tutorial-id="${id}"]`);
  await expectStep(page, `${id}#0`);
}

export const schedules = (page: Page) =>
  page.evaluate(() => {
    const m = window.services.scheduleManagementService;
    return {
      names: m.getAllSchedules().map(s => s.name),
      active: m.getAllSchedules().find(s => s.id === m.getActiveScheduleId())
        ?.name as string,
    };
  });

/** Saves the student's own ranking: the defaults, but for what is given. */
export function saveRanking(
  page: Page,
  own: Partial<RankingPreferences>,
): Promise<void> {
  return page.evaluate(
    autoSchedule =>
      window.services.profileStateManager.updatePreferences({ autoSchedule }),
    { ...DEFAULT_RANKING_PREFERENCES, ...own },
  );
}

/** What each active filter holds, by filter id; only the ones read here are typed. */
export interface ActiveCriteria {
  searchText?: SearchTextFilterCriteria;
  term?: TermFilterCriteria;
  periodConflict?: ConflictCriteria;
}

export const filters = (page: Page): Promise<ActiveCriteria> =>
  page.evaluate(
    () =>
      Object.fromEntries(
        window.services.filterService
          .getActiveFilters()
          .map(f => [f.id, f.criteria]),
      ) as ActiveCriteria,
  );
