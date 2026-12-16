import { test as base, expect, type Page } from '@playwright/test';
import type { LocalCalendarEvent } from '../../src/types/schedule';

/**
 * Every spec imports `test` and `expect` from here instead of
 * @playwright/test. The page fixture records console warnings and errors, and
 * uncaught page errors, and fails the test if any were logged: a Svelte
 * runtime warning or a stray logger.error is a bug even when the assertions
 * pass.
 *
 * A test that provokes one on purpose (a bad import file, a boot failure)
 * lists the messages it expects with `test.use({ expectedConsole: /a|b/ })`
 * (one pattern: Playwright reads an array option as [value, options]);
 * anything else still fails.
 */
/** The planner in the test's page, opened and reloaded only through here. */
export interface App {
  /**
   * Opens the planner and returns once its startup has finished. Unless it is
   * a first visit, which starts the welcome tutorial, the visit is marked as
   * made already so the tutorial's box doesn't cover what the test touches.
   */
  open(options?: { firstVisit?: boolean }): Promise<void>;
  /** Reloads the planner and returns once its startup has finished. */
  reload(): Promise<void>;
  /** Lets `count` animation frames pass, for what should not have changed. */
  frames(count?: number): Promise<void>;
  /**
   * Waits until every running animation and CSS transition has finished.
   * Ones that loop forever (a pulsing highlight) are not waited for.
   */
  settled(): Promise<void>;
  /** Waits until everything the app changed has been written to storage. */
  saved(): Promise<void>;
  /**
   * Picks courses into the active schedule, by code such as `CS 3733`.
   * Returns their ids.
   */
  select(codes: string[]): Promise<string[]>;
  /** Replaces the active schedule's calendar events, as the app does. */
  setEvents(events: LocalCalendarEvent[]): Promise<void>;
}

export const test = base.extend<{
  expectedConsole: RegExp | undefined;
  /**
   * `full` plays the app's real animations. The default skips them, which
   * stops specs waiting on every dialog, but a bug that only shows while
   * something moves (a focus call lost to a transition, a click that lands on
   * a dialog still rising) cannot show then: those specs opt back in with
   * `test.use({ motion: 'full' })`.
   */
  motion: 'reduce' | 'full';
  app: App;
}>({
  expectedConsole: [undefined, { option: true }],
  motion: ['reduce', { option: true }],

  page: async ({ page, expectedConsole }, use) => {
    const unexpected: string[] = [];
    const record = (kind: string, text: string) => {
      // Playwright's own Firefox instrumentation reports aborted requests on
      // reload as console errors; they are not the app's.
      if (text.includes('chrome://juggler/')) return;
      if (!expectedConsole?.test(text)) {
        unexpected.push(`${kind}: ${text}`);
      }
    };
    page.on('console', msg => {
      const type = msg.type();
      if (type === 'warning' || type === 'error') record(type, msg.text());
    });
    page.on('pageerror', error => record('pageerror', error.message));
    // appModuleUrl reads resource timing, which stops recording once its buffer
    // fills. The app was at 242 of the 250-entry default, so raise it well clear.
    await page.addInitScript(() =>
      performance.setResourceTimingBufferSize(2000),
    );

    await use(page);

    expect(unexpected, 'console warnings or errors during the test').toEqual(
      [],
    );
  },

  app: async ({ page, motion }, use) => {
    // emulateMedia, not test.use({ reducedMotion }): Firefox's matchMedia
    // doesn't see the context option.
    await page.emulateMedia({
      reducedMotion: motion === 'reduce' ? 'reduce' : 'no-preference',
    });
    // Data arriving is not the end of startup: it still loads the degree
    // record, resets the undo baseline, applies the saved theme and decides on
    // the tutorial, and a test that moves earlier races each of those.
    const ready = () => page.evaluate(() => window.appReady);
    await use({
      async open({ firstVisit = false } = {}) {
        if (!firstVisit) {
          await page.addInitScript(() =>
            localStorage.setItem('wpi_visited', '1'),
          );
        }
        await page.goto('/');
        await ready();
      },
      async reload() {
        await page.reload();
        await ready();
      },
      async frames(count = 2) {
        await page.evaluate(async n => {
          for (let i = 0; i < n; i++) {
            await new Promise(next => requestAnimationFrame(next));
          }
        }, count);
      },
      async settled() {
        await page.waitForFunction(() =>
          document
            .getAnimations()
            .every(a => a.effect?.getComputedTiming().iterations === Infinity),
        );
      },
      async saved() {
        await page.waitForFunction(
          () => !window.services.profileStateManager.hasPendingSaves(),
        );
      },
      async select(codes) {
        return page.evaluate(async picks => {
          const { courseDataService, courseSelectionService } = window.services;
          const ids: string[] = [];
          for (const code of picks) {
            const [dept, num] = code.split(' ');
            const course = courseDataService
              .getAllDepartments()
              .find(d => d.abbreviation === dept)
              ?.courses.find(c => c.number === num);
            if (!course) throw new Error(`${code} is not in the catalog`);
            await courseSelectionService.selectCourse(course);
            ids.push(course.id);
          }
          return ids;
        }, codes);
      },
      async setEvents(events) {
        await page.evaluate(localEvents => {
          const { profileStateManager } = window.services;
          const schedule = profileStateManager.getActiveSchedule();
          if (!schedule) throw new Error('There is no active schedule');
          profileStateManager.updateSchedule(
            schedule.id,
            { localEvents },
            'calendar-event',
          );
        }, events);
      },
    });
  },
});

/**
 * Resolve a source module's URL from the page's OWN module graph.
 *
 * Tests that poke at app internals must import the exact module instance the
 * mounted app uses. A dev server that has served an HMR update stamps every
 * import specifier with a `?t=<timestamp>` cache-bust query, so importing the
 * bare path loads a SECOND copy of the module -- with its own `$state`
 * singletons -- that no mounted component ever reads. Since
 * playwright.config.ts reuses an already-running dev server, that is the
 * normal local case, not an edge case. Looking the URL up from resource timing
 * gets whichever form the app actually loaded.
 */
export async function appModuleUrl(page: Page, path: string): Promise<string> {
  const url = await page.evaluate(p => {
    return (
      performance
        .getEntriesByType('resource')
        .map(e => e.name)
        .find(n => n.includes(p)) ?? null
    );
  }, path);
  // Deliberately no bare-path fallback: importing the bare path is exactly the
  // bug this helper exists to prevent, and it fails SILENTLY (the detached copy
  // accepts every mutation, so state-only assertions still pass). Fail loudly.
  if (!url) {
    throw new Error(
      `${path} is not in the page's module graph, so its live instance cannot ` +
        `be addressed. If the app grew past the resource-timing buffer, raise the ` +
        `size in the page fixture.`,
    );
  }
  return url;
}

export { expect };
export type { Download, Locator, Page } from '@playwright/test';
