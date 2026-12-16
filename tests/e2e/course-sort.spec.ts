import { test, expect } from './fixtures';

test('sorting cycles through code and name without filtering courses', async ({
  app,
  page,
}) => {
  await app.open();
  await page.locator('.department-item').first().click();
  const sort = page.getByRole('button', { name: /^Sort:/ });
  const rows = page.locator('[data-course-item] [data-open-btn]');
  await expect(rows).toHaveCount(100);
  const footer = page.locator('[data-list-footer]');
  const count = await footer.innerText();
  const original = await rows.allTextContents();
  for (const label of [
    'Code descending',
    'Name A–Z',
    'Name Z–A',
    'Code ascending',
  ]) {
    await sort.click();
    await expect(sort).toHaveAccessibleName(`Sort: ${label}`);
    if (label.startsWith('Code')) {
      await expect(sort.locator('svg')).toBeVisible();
      await expect(sort.locator('[data-ascending]')).toHaveAttribute(
        'data-ascending',
        String(label === 'Code ascending'),
      );
    }
    await expect(footer).toHaveText(count);
    const values = await rows.evaluateAll(
      (buttons, byName) =>
        buttons.map(button =>
          byName
            ? button.getAttribute('aria-label')!.split(' ').slice(1).join(' ')
            : button.textContent,
        ),
      label.startsWith('Name'),
    );
    const direction =
      label === 'Code descending' || label === 'Name Z–A' ? -1 : 1;
    expect(values).toEqual(
      [...values].sort((a, b) => direction * a.localeCompare(b)),
    );
  }
  expect(await rows.allTextContents()).toEqual(original);
});
