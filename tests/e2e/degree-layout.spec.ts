import { test, expect, type Page } from './fixtures';
import { PDF_JS_NOISE, openSheet } from './degreePage';

/**
 * Where the list stands and how the sheet fits at each width: the list is a
 * column beside the sheet, or a strip under it below 992px, and the sheet
 * fills the width it is given until the student zooms.
 */

test.use({ expectedConsole: PDF_JS_NOISE });

const rect = async (page: Page, selector: string) =>
  (await page.locator(selector).boundingBox())!;

test.describe('at 1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the list stands beside the sheet, which fits its width', async ({
    page,
  }) => {
    await openSheet(page, ['CS 3733']);
    const list = await rect(page, '.degree-list');
    const pane = await rect(page, '.sheet-pane');
    const sheet = await rect(page, '.sheet-page');
    expect(list.x + list.width).toBeLessThanOrEqual(pane.x + 1);
    expect(sheet.width).toBeLessThanOrEqual(pane.width);
    expect(pane.width - sheet.width).toBeLessThan(30);
  });

  test('zooms in and out, and back to fitting', async ({ page }) => {
    await openSheet(page);
    const fit = page.locator('.sheet-zoom-fit');
    const width = async () => (await rect(page, '.sheet-page')).width;
    const fitted = await width();
    await expect(fit).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Zoom in' }).click();
    expect(await width()).toBeGreaterThan(fitted);
    await expect(fit).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await page.getByRole('button', { name: 'Zoom out' }).click();
    expect(await width()).toBeLessThan(fitted);
    await fit.click();
    expect(await width()).toBeCloseTo(fitted, 0);
  });

  test('the sheet does not move when a course is picked up', async ({
    page,
  }) => {
    await openSheet(page, ['CS 3733']);
    const before = await rect(page, '.sheet-page');
    await page.locator('.course-tile').first().click();
    expect(await rect(page, '.sheet-page')).toEqual(before);
  });
});

test.describe('at 755x800', () => {
  test.use({ viewport: { width: 755, height: 800 } });

  test('the list is a strip under the sheet', async ({ page }) => {
    await openSheet(page, ['CS 3733']);
    const list = await rect(page, '.degree-list');
    const pane = await rect(page, '.sheet-pane');
    expect(list.y).toBeGreaterThanOrEqual(pane.y + pane.height - 1);
    expect(list.height).toBeLessThan(110);
    expect(Math.round(list.y + list.height)).toBeLessThanOrEqual(800);
  });
});
