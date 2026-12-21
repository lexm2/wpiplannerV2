import { test, expect, type Locator } from './fixtures';
import { touchDrag } from './interactions';
import { IPHONE_UA, PHONE } from './devices';
import {
  BOX,
  PDF_JS_NOISE,
  box,
  importRecord,
  placed,
  tile,
} from './degreePage';

/**
 * The sheet on a phone: it opens wide enough to read one of its two columns,
 * the courses are a strip under it, and a tap picks a course up and a second
 * tap puts it in a box. Swipe along the strip to browse or drag up to place.
 */

test.use({
  viewport: PHONE,
  hasTouch: true,
  userAgent: IPHONE_UA,
  expectedConsole: PDF_JS_NOISE,
});

test.beforeEach(async ({ app, page }) => {
  await app.open();
  await app.select(['CS 3733', 'CS 4241']);
  await page.locator('#degree-tab').tap();
  await importRecord(page);
});

test('taps a course and then a box, or just beside one', async ({ page }) => {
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

  // A tap just beside a box counts as on it.
  await box(page, BOX.hua1).scrollIntoViewIfNeeded();
  const at = (await box(page, BOX.hua1).boundingBox())!;
  await tile(page, 'CS 3733').tap();
  await page.touchscreen.tap(at.x - 5, at.y + at.height / 2);
  await expect(placed(page, BOX.hua1)).toContainText('CS 3733');
});

test('only the sheet and the strip scroll, and every control off the sheet is tall enough to tap', async ({
  page,
}) => {
  const size = await page.evaluate(() => ({
    across: document.documentElement.scrollWidth,
    pane: document.querySelector('.sheet-pane')!.scrollWidth,
  }));
  expect(size.across).toBe(390);
  expect(size.pane).toBeGreaterThan(390);

  // Every control off the sheet is at least 40px tall.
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

async function center(locator: Locator) {
  const rect = (await locator.boundingBox())!;
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

async function drag(from: Locator, to: Locator) {
  const { x, y } = await center(from);
  const end = await center(to);
  return touchDrag(from.page(), x, y, end.x - x, end.y - y, 8, {
    release: false,
  });
}

test('drags a course onto the sheet, between rows and back to the strip', async ({
  page,
}) => {
  const second = 'humanities-and-arts/2';
  const release = await drag(tile(page, 'CS 3733'), box(page, BOX.hua1));
  await expect(page.locator('.sheet-target')).toBeVisible();
  await expect(page.locator('.touch-ghost')).toContainText('CS 3733');
  await release();
  await expect(placed(page, BOX.hua1)).toContainText('CS 3733');
  const move = await drag(placed(page, BOX.hua1), box(page, second));
  await move();
  await expect(placed(page, second)).toContainText('CS 3733');
  const remove = await drag(
    placed(page, second),
    page.locator('.degree-list-inner'),
  );
  await remove();
  await expect(tile(page, 'CS 3733')).toBeVisible();
  await expect(page.locator('.course-ghost')).toHaveCount(0);
});

test('leaves sideways swipes to the strip and cleans up cancelled touches', async ({
  page,
}) => {
  const course = tile(page, 'CS 3733');
  const { x, y } = await center(course);
  const release = await touchDrag(page, x, y, 200, -10, 8, { release: false });
  await expect(page.locator('.course-ghost')).toHaveCount(0);
  await release();
  await drag(course, box(page, BOX.hua1));
  await expect(page.locator('.touch-ghost')).toBeVisible();
  await course.dispatchEvent('touchcancel');
  await expect(page.locator('.course-ghost')).toHaveCount(0);
  await expect(course).toHaveAttribute('aria-pressed', 'false');
});

test('can reach both sides of the sheet on a narrow phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const left = () => page.locator('.sheet-pane').evaluate(el => el.scrollLeft);
  await page.getByRole('button', { name: 'Show right side' }).tap();
  await expect.poll(left).toBeGreaterThan(200);
  await page.getByRole('button', { name: 'Show left side' }).tap();
  await expect.poll(left).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test('keeps the sheet usable when the phone rotates to landscape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 755, height: 400 });
  await expect(page.locator('.sheet-pan')).toHaveCount(0);
  await expect
    .poll(async () => (await page.locator('.sheet-pane').boundingBox())!.height)
    .toBeGreaterThan(145);
  await expect(tile(page, 'CS 3733')).toBeInViewport();
});

test('keeps the Degree toolbar on one row at 692px wide', async ({ page }) => {
  await page.setViewportSize({ width: 692, height: 800 });
  await expect(page.locator('.sheet-pan')).toHaveCount(0);
  const program = await center(
    page.locator('.sheet-picker-program .picker-trigger'),
  );
  const download = await center(
    page.getByRole('button', { name: 'Download PDF' }),
  );
  expect(Math.abs(program.y - download.y)).toBeLessThan(2);
  expect((await page.locator('.sheet-bar').boundingBox())!.height).toBeLessThan(
    60,
  );
});

test('searches programs and picks a concentration on a narrow phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const program = page.getByRole('button', {
    name: 'Program, Computer Science',
  });
  await program.tap();
  const picker = page.getByRole('dialog', { name: 'Program' });
  await expect(
    picker.getByRole('heading', { name: 'C', exact: true }),
  ).toBeVisible();
  const search = picker.getByRole('searchbox');
  await search.fill('xyz');
  await expect(picker.getByRole('status')).toContainText('No matches');
  await search.fill('busin');
  const business = picker.getByRole('button', {
    name: 'Business',
    exact: true,
  });
  expect((await business.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await business.tap();
  const concentration = page.getByRole('button', { name: /^Concentration,/ });
  await concentration.tap();
  await page
    .getByRole('button', { name: 'General Business', exact: true })
    .tap();
  await expect(concentration).toHaveText('General Business');
  await expect(
    page.getByRole('button', { name: 'Class of, 2029' }),
  ).toBeInViewport();
  expect(
    await page
      .locator('.sheet-picker')
      .evaluate(el => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
});

test('dismisses the picker without changing the sheet and supports keyboard selection', async ({
  page,
}) => {
  const program = page.getByRole('button', {
    name: 'Program, Computer Science',
  });
  await program.tap();
  await page.touchscreen.tap(120, 100);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await program.tap();
  await page.keyboard.press('Escape');
  await expect(program).toBeFocused();
  const year = page.locator('.sheet-picker-year button.picker-trigger');
  await year.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(year).toHaveText('2028');
});
