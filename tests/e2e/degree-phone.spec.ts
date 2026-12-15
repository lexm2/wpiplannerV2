import { test, expect, type Page } from './fixtures';
import { fileURLToPath } from 'node:url';

/**
 * The tracking sheet on a phone. Touch can't drag a course, so placing one
 * goes through the Move sheet; the rail becomes the To place list at the top
 * of the page, and the summary folds to one line.
 *
 * Firefox has no `isMobile`, so a phone is a 390x844 touch viewport with an
 * iPhone user agent, as in narrow-layout.spec.ts.
 */

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const fixture = fileURLToPath(
  new URL('../fixtures/academic-progress-sample.xlsx', import.meta.url),
);

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  userAgent: IPHONE_UA,
});

/** Load the app, import the fixture, and put two courses in the schedule. */
async function setup(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
  await page.goto('/');
  await page.waitForFunction(
    () =>
      (window as any).services?.courseDataService?.getAllDepartments()?.length >
      0,
    undefined,
    { timeout: 30000 },
  );
  await page.locator('#degree-tab').tap();
  await page.setInputFiles('#degree-import-file', fixture);
  const warning = page.locator('[data-modal-type="degree-import-warning"]');
  await warning.getByRole('button', { name: 'Got it' }).tap();
  await warning.waitFor({ state: 'detached' });
  await page.evaluate(async () => {
    const s = (window as any).services;
    const cs = s.courseDataService
      .getAllDepartments()
      .find((d: any) => d.abbreviation === 'CS').courses;
    for (const n of ['3733', '4241']) {
      await s.courseSelectionService.selectCourse(
        cs.find((c: any) => c.number === n),
      );
    }
  });
}

const scheduleRows = (page: Page) =>
  page.locator('.degree-to-place-row[data-entry-key^="sc:"]');

test('unplaced courses are listed at the top, not in a rail', async ({
  page,
}) => {
  await setup(page);
  await expect(page.locator('.degree-rail')).toHaveCount(0);
  await expect(scheduleRows(page)).toHaveCount(2);

  // Its count also sits in the bottom bar's left slot.
  const barButton = page.locator('.drawer-toggle-to-place');
  await expect(barButton).toBeVisible();
  await expect(barButton.locator('.drawer-toggle-count')).not.toHaveText('0');
});

test('tapping a course places it through the Move sheet', async ({ page }) => {
  await setup(page);
  await scheduleRows(page).filter({ hasText: 'CS 3733' }).tap();

  const sheet = page.locator('[data-modal-type="move-course"]');
  await expect(sheet).toBeVisible();
  // The sheet reaches the bottom of the screen and fits on it.
  // (Polled: it rises into place.)
  const dialog = sheet.locator('.modal-dialog');
  await expect
    .poll(async () => {
      const box = (await dialog.boundingBox())!;
      return box.y >= 0 && Math.round(box.y + box.height);
    })
    .toBe(844);

  await sheet
    .locator('.move-sheet-section', { hasText: 'COMPUTER SCIENCE' })
    .first()
    .tap();
  await expect(sheet).toHaveCount(0);
  await expect(scheduleRows(page)).toHaveCount(1);
  const placed = page.locator('.sheet-slot', {
    has: page.locator('.course-tile-code', { hasText: 'CS 3733' }),
  });
  await expect(placed).toHaveCount(1);

  // From its slot, the same sheet takes it back out.
  await placed.locator('.assign-menu-trigger').tap();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Back to To place' }).tap();
  await expect(scheduleRows(page)).toHaveCount(2);
});

test('the summary folds to one line', async ({ page }) => {
  await setup(page);
  const summary = page.locator('.degree-summary');
  expect((await summary.boundingBox())!.height).toBeLessThan(100);
  await expect(summary.locator('.degree-credit-stats')).toHaveCount(0);

  await summary.locator('.degree-summary-toggle').tap();
  await expect(summary.locator('.degree-credit-stats')).toBeVisible();
});

test('every phone control is at least 40px tall', async ({ page }) => {
  await setup(page);
  const short = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#degree-page button')]
      .filter(b => b.offsetParent && b.getBoundingClientRect().height < 40)
      .map(
        b => `${b.className}: ${Math.round(b.getBoundingClientRect().height)}`,
      ),
  );
  expect(short).toEqual([]);
});
