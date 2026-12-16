import { test, expect } from './fixtures';

test('phone dialogs share header styling and term choices work by keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
  await page.goto('/');
  await page.click('#filter-btn');
  const dialog = page.getByRole('dialog');
  const header = dialog.locator('.modal-header');
  const headingStyle = () =>
    header.evaluate(el => {
      const title = getComputedStyle(el.querySelector('h2')!);
      return [getComputedStyle(el).padding, title.fontSize, title.fontWeight];
    });
  const term = dialog.locator('[data-term-option] input').first();
  await expect(term).toBeVisible();
  const original = await term.isChecked();
  await term.press('Space');
  await expect(term).toBeChecked({ checked: !original });
  const filterStyle = await headingStyle();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.click('#settings-menu-btn');
  await page.click('#settings-schedules-btn');
  await expect(header).toBeVisible();
  expect(await headingStyle()).toEqual(filterStyle);
  await expect(
    dialog.getByRole('button', { name: 'New Schedule' }),
  ).toBeInViewport();
});

test('event terms share one row at 320px', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
  await page.goto('/');
  await page.click('#schedule-tab');
  await page.click('#calendar-events-btn');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Add event' })
    .click();
  await page.setViewportSize({ width: 320, height: 850 });
  const dialog = page.locator('[data-modal-type="local-event"]');
  const terms = dialog.locator('[data-term-option]');
  await expect(terms).toHaveCount(4);
  await expect
    .poll(() =>
      terms.evaluateAll(
        items =>
          new Set(items.map(item => item.getBoundingClientRect().top)).size,
      ),
    )
    .toBe(1);
  expect(
    await dialog
      .locator('.modal-body')
      .evaluate(el => el.scrollWidth - el.clientWidth),
  ).toBe(0);
});
