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

test('a new search starts on relevance, and clearing it brings the catalog order back', async ({
  app,
  page,
}) => {
  await app.open();
  const sort = page.getByRole('button', { name: /^Sort:/ });
  const search = page.locator('#search-input');
  await sort.click();
  await expect(sort).toHaveAccessibleName('Sort: Code descending');
  for (let i = 0; i < 2; i++) {
    await search.fill('calculus');
    await expect(sort).toHaveAccessibleName('Sort: Relevance');
    await sort.click();
    await expect(sort).toHaveAccessibleName('Sort: Code ascending');
    // Typing more is the same search, so the order picked for it stays.
    await search.fill('calculus i');
    await expect(sort).toHaveAccessibleName('Sort: Code ascending');
    await search.fill('');
    await expect(sort).toHaveAccessibleName('Sort: Code descending');
  }
});
