import { contrast } from './contrast';
import { test, expect } from './fixtures';

test('gallery previews real controls without changing saved preferences', async ({
  page,
}) => {
  await page.goto('design-system.html');
  await expect(
    page.getByRole('heading', { name: 'Design system' }),
  ).toBeVisible();
  const saved = await page.evaluate(() => JSON.stringify(localStorage));
  for (const name of [
    'WPI Classic',
    'WPI Light',
    'High Contrast',
    'WPI Dark',
  ]) {
    const theme = page.getByRole('button', { name, exact: true });
    await theme.click();
    await expect(theme).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.planner-card').first()).toHaveCSS(
      'border-radius',
      '8px',
    );
  }
  await page
    .getByRole('button', { name: 'Select lecture', exact: true })
    .click();
  await expect(page.getByText('Selected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Apply' })).toBeDisabled();
  const program = page.getByRole('button', { name: /^Program,/ });
  await program.click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Chemistry' })
    .click();
  await expect(program).toHaveText('Chemistry');
  const oneTime = page.getByRole('button', { name: 'One-time' });
  await oneTime.click();
  await expect(oneTime).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('slider').press('Home');
  await expect(page.getByRole('meter')).toHaveJSProperty('value', 25);
  await expect(page.getByText('Full', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(saved);
});

test('gallery fits a narrow screen and honors reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('design-system.html');
  const main = page.getByRole('main');
  await expect(main).toBeVisible();
  expect(await main.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await expect(page.getByRole('button', { name: 'Apply' })).toHaveCSS(
    'transition-duration',
    /^0s(, 0s)*$/,
  );
});

for (const [name, minimum] of [
  ['WPI Classic', 4.5],
  ['High Contrast', 7],
] as const) {
  test(`${name} status labels contrast against their rendered backgrounds`, async ({
    page,
  }) => {
    await page.goto('design-system.html');
    await page.getByRole('button', { name, exact: true }).click();
    const samples = page.locator('.section-period-type');
    await expect(samples).toHaveCount(3);
    await expect
      .poll(async () => {
        const colors = await samples.evaluateAll(nodes =>
          nodes.map(node => {
            const { color, backgroundColor } = getComputedStyle(node);
            return [color, backgroundColor];
          }),
        );
        return Math.min(...colors.map(([text, fill]) => contrast(text, fill)));
      })
      .toBeGreaterThanOrEqual(minimum);
    if (name === 'High Contrast') {
      for (const status of ['open', 'full']) {
        const badge = page.locator(
          `[data-term-badge][data-status="${status}"]`,
        );
        const [text, fill] = await badge.evaluate(node => {
          const style = getComputedStyle(node);
          return [style.color, style.backgroundColor];
        });
        expect(contrast(text, fill)).toBeGreaterThanOrEqual(minimum);
      }
      await expect(
        page.locator('[data-term-badge][data-status="unavailable"]'),
      ).toHaveCSS('border-style', 'dashed');
    }
  });
}
