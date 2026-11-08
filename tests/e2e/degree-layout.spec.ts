import { test, expect, type Page } from './fixtures';
import { fileURLToPath } from 'node:url';

/**
 * The tracking sheet's layout at the widths it changes at: whole sections in
 * as many columns as the pane holds, one column with To place listed above it,
 * and touch screens placing through the Move sheet.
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

/** The left edge of every sheet section, notes aside, in page order. */
const sectionXs = (page: Page) =>
  page
    .locator('.sheet-section:not(.sheet-notes)')
    .evaluateAll(els =>
      els.map(e => Math.round(e.getBoundingClientRect().left)),
    );

test.describe('at 2560x1340', () => {
  test.use({ viewport: { width: 2560, height: 1340 } });

  test('spreads the sections across the whole pane', async ({ page }) => {
    await setup(page);
    const xs = await sectionXs(page);
    expect(new Set(xs).size).toBe(4);
    // The last column ends at the pane's edge, not partway across it.
    const content = (await page.locator('.degree-content').boundingBox())!;
    const flow = (await page.locator('.sheet-flow').boundingBox())!;
    expect(content.x + content.width - (flow.x + flow.width)).toBeLessThan(40);
  });
});

test.describe('at 1280x800', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('shows each section whole, in two columns beside the rail', async ({
    page,
  }) => {
    await setup(page);
    // The CS sheet's eight sections, each once.
    expect(await sectionXs(page)).toHaveLength(8);
    const hua = page.locator('.sheet-section', {
      hasText: 'HUMANITIES AND ARTS',
    });
    const cs = page.locator('.sheet-section').filter({
      has: page.getByRole('heading', { name: /^COMPUTER SCIENCE/ }),
    });
    const left = (await hua.boundingBox())!;
    const right = (await cs.boundingBox())!;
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
    expect(new Set(await sectionXs(page)).size).toBe(1);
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
