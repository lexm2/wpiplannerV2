import { expect, type Locator, type Page } from './fixtures';
import { fileURLToPath } from 'node:url';

/**
 * The Degree page with the sample Workday export on it.
 *
 * The export's major is Computer Science and its first WPI term is Fall 2025,
 * so it opens the class of 2029 sheet. CS 1102 goes in row 16 ("Any CS") and
 * CS 3013 in row 22 (SYSTEMS); MA 1021 counts toward nothing and waits on the
 * list with two others.
 */

export const DEGREE_FIXTURE = fileURLToPath(
  new URL('../fixtures/academic-progress-sample.xlsx', import.meta.url),
);

/** How many of the export's courses have no box of their own. */
export const UNPLACED = 3;

/**
 * pdf.js's legacy build tests the browser's Array.includes as it loads, which
 * Svelte's dev-only check on that method mistakes for a bug. Every spec that
 * draws a sheet sets `expectedConsole` to this.
 */
export const PDF_JS_NOISE = /state_proxy_equality_mismatch/;

/** Boxes of the class of 2029 sheet, by row. */
export const BOX = {
  hua1: 'humanities-and-arts/1',
  iqp: 'the-interactive-qualifying-project/iqp/1',
  free: 'free-electives/1',
  anyCs: 'computer-science/any-cs-1101-1102-recommended/1',
  cs2000: 'computer-science/cs-2000-or-higher/1',
  cs2000b: 'computer-science/cs-2000-or-higher/2',
  systems: 'computer-science/systems/1',
  theory: 'computer-science/theory-and-languages/1',
  design: 'computer-science/design/1',
  socialImps: 'computer-science/social-imps/1',
  cs4000: 'computer-science/cs-4000-or-higher/1',
  mqp: 'computer-science/mqp/1',
  science: 'basic-science-and-or-engineering-science/1',
} as const;

export async function loadApp(page: Page): Promise<void> {
  // Skip the first-visit welcome tutorial so it doesn't overlay the flow.
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
  await page.goto('/');
  await page.waitForFunction(
    () =>
      (window as any).services?.courseDataService?.getAllDepartments()?.length >
      0,
    undefined,
    { timeout: 30000 },
  );
}

/** Put courses in the active schedule, by code. */
export async function schedule(page: Page, codes: string[]): Promise<void> {
  await page.evaluate(async picks => {
    const s = (window as any).services;
    await s.scheduleManagementService.initialize();
    for (const code of picks) {
      const [dept, num] = code.split(' ');
      const course = s.courseDataService
        .getAllDepartments()
        .find((d: any) => d.abbreviation === dept)
        .courses.find((c: any) => c.number === num);
      await s.courseSelectionService.selectCourse(course);
    }
  }, codes);
}

/**
 * The import opens the `degree-import-warning` advisory when it succeeds, and
 * its backdrop swallows pointer events.
 */
export async function importRecord(page: Page): Promise<void> {
  await page.setInputFiles('#degree-import-file', DEGREE_FIXTURE);
  const warning = page.locator('[data-modal-type="degree-import-warning"]');
  await warning.getByRole('button', { name: 'Got it' }).click();
  await warning.waitFor({ state: 'detached' });
  await sheetShown(page);
}

/** WPI's page is drawn, not only its boxes. */
export const sheetShown = (page: Page): Promise<void> =>
  expect(page.locator('.sheet-picture canvas')).toBeVisible();

export async function openSheet(
  page: Page,
  codes: string[] = [],
): Promise<void> {
  await loadApp(page);
  await schedule(page, codes);
  await page.click('#degree-tab');
  await importRecord(page);
}

/** What takes a course in a box: its first line, its tick, or a course. */
export const box = (page: Page, key: string): Locator =>
  page.locator(`.sheet-page [data-box-key="${key}"]`).first();

/** The course in a box. */
export const placed = (page: Page, key: string): Locator =>
  page.locator(`.sheet-course[data-box-key="${key}"]`);

export const tile = (page: Page, code: string): Locator =>
  page.locator('.course-tile', { hasText: code });

export const listCount = (page: Page): Locator =>
  page.locator('.degree-list-count');

/** Press on one element and move to another, both scrolled into view. */
export async function dragOver(
  page: Page,
  from: Locator,
  to: Locator,
): Promise<void> {
  await from.scrollIntoViewIfNeeded();
  await to.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, {
    steps: 3,
  });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
}

export async function drag(
  page: Page,
  from: Locator,
  to: Locator,
): Promise<void> {
  await dragOver(page, from, to);
  await page.mouse.up();
}
