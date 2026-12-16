import { test, expect, type Page } from './fixtures';
import { PDF_JS_NOISE, sheetShown } from './degreePage';
import { IPHONE_UA, PHONE } from './devices';
import { touchDrag } from './interactions';

/** Swiping between pages and closing drawers with a finger, on a phone. */

test.describe('phone gestures', () => {
  test.use({
    // A swipe is judged against the page sliding under the finger.
    motion: 'full',
    viewport: PHONE,
    userAgent: IPHONE_UA,
    hasTouch: true,
    expectedConsole: PDF_JS_NOISE, // swiping to Degree draws a sheet
  });

  const activeTab = (page: Page) =>
    page.evaluate(() => document.querySelector('.nav-tab.active')!.id);

  // The marker's left edge, in tabs from the first one.
  const markerAt = (page: Page) =>
    page.evaluate(() => {
      const marker = document
        .querySelector('.nav-tab-marker')!
        .getBoundingClientRect();
      const first = document
        .querySelector('#planner-tab')!
        .getBoundingClientRect();
      return Math.round((marker.left - first.left) / first.width);
    });

  test('swiping sideways moves between pages, and the marker follows', async ({
    app,
    page,
  }) => {
    await app.open();
    await touchDrag(page, 250, 400, -200, 0, 10);
    await expect.poll(() => activeTab(page)).toBe('schedule-tab');
    await expect.poll(() => markerAt(page)).toBe(1);

    await touchDrag(page, 250, 400, -200, 0, 10);
    await expect.poll(() => activeTab(page)).toBe('degree-tab');
    // Past the last page there is nothing to swipe to.
    // The sheet pans sideways itself, so the swipe starts on the line above it.
    const line = (await page.locator('.sheet-status').boundingBox())!;
    const y = line.y + line.height / 2;
    await touchDrag(page, 250, y, -200, 0, 10);
    await page.waitForTimeout(400);
    expect(await activeTab(page)).toBe('degree-tab');
    await sheetShown(page);
    await touchDrag(page, 150, y + 200, 200, 0, 10);
    await page.waitForTimeout(400);
    expect(await activeTab(page)).toBe('degree-tab');

    await touchDrag(page, 150, y, 200, 0, 10);
    await expect.poll(() => activeTab(page)).toBe('schedule-tab');
    await expect.poll(() => markerAt(page)).toBe(1);
  });

  // The incoming page is pinned beside the current one for the drag. It
  // must stop at the bottom bar as it will once it lands - the schedule's own
  // height: 100% once stretched it to the whole screen, so its hour rows
  // changed size the moment the swipe finished.
  test('the incoming page is its final size mid-swipe', async ({
    app,
    page,
  }) => {
    await app.open();
    const lift = await touchDrag(page, 300, 400, -150, 0, 10, {
      release: false,
    });
    const heights = await page.evaluate(() => ({
      bottom: document.querySelector('#schedule-page')!.getBoundingClientRect()
        .bottom,
      barTop: document.querySelector('.app-header')!.getBoundingClientRect()
        .top,
    }));
    await lift();
    expect(heights.bottom).toBe(heights.barTop);
  });

  test('a short drag or a vertical one stays on the page', async ({
    app,
    page,
  }) => {
    await app.open();
    await touchDrag(page, 250, 400, -60, 0, 30);
    await touchDrag(page, 200, 600, 0, -200, 10);
    await page.waitForTimeout(400);
    expect(await activeTab(page)).toBe('planner-tab');
    expect(await markerAt(page)).toBe(0);
  });

  test('swiping a drawer toward its side closes it', async ({ app, page }) => {
    await app.open();
    const drawer = page.locator('.sidebar');
    await page.locator('.drawer-toggle-departments').tap();
    await expect(drawer).toBeVisible();

    // A short, slow drag springs back open - and, with a drawer open, the
    // pages underneath do not move.
    await touchDrag(page, 250, 400, -40, 0, 30);
    await page.waitForTimeout(400);
    await expect(drawer).toBeVisible();
    expect(await activeTab(page)).toBe('planner-tab');

    await touchDrag(page, 250, 400, -200, 0, 10);
    await expect(drawer).toBeHidden();
  });
});

// The single-term view follows the width live, not just the width at load.
