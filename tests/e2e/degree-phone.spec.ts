import { test, expect } from './fixtures';
import {
  BOX,
  PDF_JS_NOISE,
  box,
  importRecord,
  loadApp,
  placed,
  schedule,
  tile,
} from './degreePage';

/**
 * The sheet on a phone: it opens wide enough to read one of its two columns,
 * the courses are a strip under it, and a tap picks a course up and a second
 * tap puts it in a box. Dragging a finger scrolls.
 *
 * Firefox has no `isMobile`, so a phone is a 390x844 touch viewport with an
 * iPhone user agent, as in narrow-layout.spec.ts.
 */

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  userAgent: IPHONE_UA,
  expectedConsole: PDF_JS_NOISE,
});

test.beforeEach(async ({ page }) => {
  await loadApp(page);
  await schedule(page, ['CS 3733', 'CS 4241']);
  await page.locator('#degree-tab').tap();
  await importRecord(page);
});

test('taps a course and then a box', async ({ page }) => {
  await tile(page, 'CS 3733').tap();
  await expect(page.locator('.sheet-status')).toContainText('CS 3733');
  await box(page, BOX.hua1).tap();
  await expect(placed(page, BOX.hua1)).toContainText('CS 3733');
  await expect(tile(page, 'CS 3733')).toHaveCount(0);

  await placed(page, BOX.hua1).tap();
  await page.getByRole('button', { name: 'Take off sheet' }).tap();
  await expect(tile(page, 'CS 3733')).toBeVisible();
  // Not in the box it left: that would open the phone's keyboard.
  await expect(box(page, BOX.hua1)).not.toBeFocused();
});

test('a tap just beside a box counts as on it', async ({ page }) => {
  const target = box(page, BOX.hua1);
  await target.scrollIntoViewIfNeeded();
  const at = (await target.boundingBox())!;
  await tile(page, 'CS 3733').tap();
  await page.touchscreen.tap(at.x - 5, at.y + at.height / 2);
  await expect(placed(page, BOX.hua1)).toContainText('CS 3733');
});

test('only the sheet and the strip scroll, never the page', async ({
  page,
}) => {
  const size = await page.evaluate(() => ({
    across: document.documentElement.scrollWidth,
    pane: document.querySelector('.sheet-pane')!.scrollWidth,
  }));
  expect(size.across).toBe(390);
  expect(size.pane).toBeGreaterThan(390);
});

test('every control off the sheet is at least 40px tall', async ({ page }) => {
  await tile(page, 'CS 3733').tap();
  await page.locator('#degree-more-btn').tap();
  const short = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        '#degree-page :is(button, select, a)',
      ),
    ]
      .filter(b => b.offsetParent && !b.closest('.sheet-page'))
      .filter(b => b.offsetHeight < 40)
      .map(b => `${b.className}: ${b.offsetHeight}`),
  );
  expect(short).toEqual([]);
});
