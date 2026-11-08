import { test, expect, type Page } from './fixtures';
import { fileURLToPath } from 'node:url';

/**
 * The tracking sheet's layout at the widths it changes at: two columns like
 * the paper sheet, one column with To place listed above it, and touch
 * screens placing through the Move sheet.
 */

const fixture = fileURLToPath(
  new URL('../fixtures/academic-progress-sample.xlsx', import.meta.url),
);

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
  await page.evaluate(async () => {
    const s = (window as any).services;
    await s.scheduleManagementService.initialize();
    const cs = s.courseDataService
      .getAllDepartments()
      .find((d: any) => d.abbreviation === 'CS').courses;
    await s.courseSelectionService.selectCourse(
      cs.find((c: any) => c.number === '3733'),
    );
  });
  await page.click('#degree-tab');
  await page.setInputFiles('#degree-import-file', fixture);
  const warning = page.locator('[data-modal-type="degree-import-warning"]');
  await warning.getByRole('button', { name: 'Got it' }).click();
  await warning.waitFor({ state: 'detached' });
  await expect(page.locator('.sheet-title')).toContainText('COMPUTER SCIENCE');
}

test.describe('at 1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('lays the sheet out in its two columns, continuing a section across', async ({
    page,
  }) => {
    await setup(page);
    const hua = page.locator('.sheet-section', {
      hasText: 'HUMANITIES AND ARTS',
    });
    const continued = page.locator('.sheet-section.is-continued');
    await expect(continued).toHaveCount(1);
    await expect(continued).toContainText('COMPUTER SCIENCE');
    const left = (await hua.first().boundingBox())!;
    const right = (await continued.boundingBox())!;
    // Side by side, with the continuation at the top of the right column.
    expect(right.x).toBeGreaterThan(left.x + left.width - 1);
    expect(Math.abs(right.y - left.y)).toBeLessThan(4);
    await expect(page.locator('.degree-rail')).toBeVisible();
  });
});

test.describe('at 755x800', () => {
  test.use({ viewport: { width: 755, height: 800 } });

  test('lists To place above the sheet instead of a rail, in one column', async ({
    page,
  }) => {
    await setup(page);
    await expect(page.locator('.degree-rail')).toHaveCount(0);
    await expect(page.locator('#degree-to-place')).toBeVisible();
    // One column runs a split section on without a second heading.
    await expect(
      page.locator('.sheet-section.is-continued .sheet-section-head'),
    ).toBeHidden();
  });
});

test.describe('on a 1280x800 touch screen', () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

  test('Place opens the Move sheet, since touch cannot drag', async ({
    page,
  }) => {
    await setup(page);
    await page
      .locator('.degree-rail .course-tile', { hasText: 'CS 3733' })
      .locator('.assign-menu-trigger')
      .tap();
    await expect(page.locator('[data-modal-type="move-course"]')).toBeVisible();
    await expect(page.locator('.assign-menu-popup')).toHaveCount(0);
  });
});
