import { test, expect, type Page } from './fixtures';
import { PDF_JS_NOISE, openSheet } from './degreePage';

/**
 * Every dropdown closes when you click anywhere outside it - including inside a
 * modal, whose dialog stops click propagation, and on controls that stop it
 * themselves (another menu's toggle). Clicking a menu's own toggle toggles it,
 * and its items still run.
 */

const PICKER = '[data-modal-type="schedule-picker"]';

test.beforeEach(async ({ page }) => {
  // Skip the first-visit welcome tutorial so it doesn't overlay the flow.
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
});

async function load(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(
    () =>
      (window as any).services?.courseDataService?.getAllDepartments()?.length >
      0,
    undefined,
    { timeout: 30000 },
  );
}

/** Modals rise in; clicking before that settles lands on stale coordinates. */
const settleModal = (page: Page) =>
  page.waitForFunction(() => {
    const el = document.querySelector('.modal-dialog');
    return !!el && el.getAnimations().length === 0;
  });

const settingsMenu = (page: Page) => page.locator('#settings-dropdown-menu');
const themeOptions = (page: Page) => page.locator('#theme-options');

/** A listed course's bookmark button stops click propagation. */
const bookmark = (page: Page) => page.getByTitle('Add bookmark').first();

test.describe('schedule picker More options menu', () => {
  test.use({ viewport: { width: 1000, height: 700 } });

  async function openPicker(page: Page): Promise<void> {
    await load(page);
    await page.evaluate(async () => {
      const sms = (window as any).services.scheduleManagementService;
      await sms.initialize();
      await sms.createNewSchedule('Second', { autoActivate: false });
    });
    await page.click('#settings-menu-btn');
    await settingsMenu(page).locator('.settings-menu-item').first().click();
    await settleModal(page);
  }

  const rows = (page: Page) => page.locator(`${PICKER} .schedule-item`);
  const openMenu = (page: Page) =>
    page.locator(`${PICKER} [data-visible="true"]`);

  test('closes on a click elsewhere inside the dialog', async ({ page }) => {
    await openPicker(page);
    await rows(page).first().getByTitle('More options').click();
    await expect(openMenu(page)).toHaveCount(1);

    await page.locator(`${PICKER} .modal-title`).click();
    await expect(openMenu(page)).toHaveCount(0);
    // The click was only spent on the menu: the picker stays open.
    await expect(page.locator(PICKER)).toBeVisible();
  });

  test('its toggle button opens and closes it', async ({ page }) => {
    await openPicker(page);
    const more = rows(page).first().getByTitle('More options');
    await more.click();
    await expect(openMenu(page)).toHaveCount(1);
    await more.click();
    await expect(openMenu(page)).toHaveCount(0);
  });

  test("another row's toggle moves the menu there", async ({ page }) => {
    await openPicker(page);
    // The lower row opens first: an open menu hangs over the rows below it.
    await rows(page).nth(1).getByTitle('More options').click();
    await rows(page).nth(0).getByTitle('More options').click();
    await expect(openMenu(page)).toHaveCount(1);
    await expect(
      rows(page).nth(0).locator('[data-visible="true"]'),
    ).toHaveCount(1);
  });

  test('its items still run', async ({ page }) => {
    await openPicker(page);
    const row = rows(page).nth(1);
    await row.getByTitle('More options').click();
    await row
      .locator('[data-visible="true"]')
      .getByRole('menuitem', { name: 'Rename' })
      .click();
    await expect(openMenu(page)).toHaveCount(0);
    await expect(row.getByLabel('Schedule name')).toBeFocused();
  });
});

// The settings menu stands in for the header controls below 1250px; above it
// the theme dropdown shows instead.
test.describe('settings dropdown', () => {
  test.use({ viewport: { width: 1000, height: 700 } });

  test('its toggle button opens and closes it', async ({ page }) => {
    await load(page);
    await page.click('#settings-menu-btn');
    await expect(settingsMenu(page)).toBeVisible();
    await page.click('#settings-menu-btn');
    await expect(settingsMenu(page)).toHaveCount(0);
  });

  test('closes on a click on the page', async ({ page }) => {
    await load(page);
    await page.click('#settings-menu-btn');
    await expect(settingsMenu(page)).toBeVisible();
    await page.getByRole('textbox', { name: 'Search courses' }).click();
    await expect(settingsMenu(page)).toHaveCount(0);
  });

  test('closes on a click on a control that stops propagation', async ({
    page,
  }) => {
    await load(page);
    await page.click('#settings-menu-btn');
    await expect(settingsMenu(page)).toBeVisible();
    // A row further down: the open menu covers the first rows' buttons.
    await page.getByTitle('Add bookmark').nth(5).click();
    await expect(settingsMenu(page)).toHaveCount(0);
    // The click still reached the control.
    await expect(page.getByTitle('Remove bookmark')).toHaveCount(1);
  });

  test('its items still run, then it closes', async ({ page }) => {
    await load(page);
    const name = page.locator('#current-theme-name');
    const before = await name.textContent();
    await page.click('#settings-menu-btn');
    await settingsMenu(page)
      .locator('[role="menuitemradio"][aria-checked="false"]')
      .first()
      .click();
    await expect(name).not.toHaveText(before ?? '');
    await expect(settingsMenu(page)).toHaveCount(0);
  });
});

test.describe('theme dropdown', () => {
  test('its toggle button opens and closes it', async ({ page }) => {
    await load(page);
    await page.click('#theme-dropdown');
    await expect(themeOptions(page)).toBeVisible();
    await page.click('#theme-dropdown');
    await expect(themeOptions(page)).toHaveCount(0);
  });

  test('closes on a click on the page', async ({ page }) => {
    await load(page);
    await page.click('#theme-dropdown');
    await expect(themeOptions(page)).toBeVisible();
    await page.locator('.app-header h1').click();
    await expect(themeOptions(page)).toHaveCount(0);
  });

  test('closes on a click on a control that stops propagation', async ({
    page,
  }) => {
    await load(page);
    await page.click('#theme-dropdown');
    await expect(themeOptions(page)).toBeVisible();
    await bookmark(page).click();
    await expect(themeOptions(page)).toHaveCount(0);
    await expect(page.getByTitle('Remove bookmark')).toHaveCount(1);
  });

  test('its options still apply, then it closes', async ({ page }) => {
    await load(page);
    await page.click('#theme-dropdown');
    const option = themeOptions(page).locator(
      'button[data-theme-id]:not([class*="active"])',
    );
    const id = await option.first().getAttribute('data-theme-id');
    await option.first().click();
    await expect(themeOptions(page)).toHaveCount(0);
    await expect(page.locator('body')).toHaveClass(
      new RegExp(`\\btheme-${id}\\b`),
    );
  });
});

test.describe('degree page menu', () => {
  test.use({ expectedConsole: PDF_JS_NOISE });

  const menu = (page: Page) => page.locator('.sheet-menu');
  const toggle = (page: Page) => page.locator('#degree-more-btn');

  test('closes on a click on the sheet', async ({ page }) => {
    await openSheet(page);
    await toggle(page).click();
    await expect(menu(page)).toBeVisible();
    await page.locator('.sheet-picture').click({ position: { x: 20, y: 20 } });
    await expect(menu(page)).toHaveCount(0);
  });

  test('its toggle button opens and closes it', async ({ page }) => {
    await openSheet(page);
    await toggle(page).click();
    await expect(menu(page)).toBeVisible();
    await toggle(page).click();
    await expect(menu(page)).toHaveCount(0);
  });

  test('its items still run, then it closes', async ({ page }) => {
    await openSheet(page);
    await toggle(page).click();
    await page.getByRole('menuitem', { name: 'Clear Workday record' }).click();
    await expect(menu(page)).toHaveCount(0);
    await expect(page.locator('[data-modal-type="confirm"]')).toBeVisible();
  });
});
