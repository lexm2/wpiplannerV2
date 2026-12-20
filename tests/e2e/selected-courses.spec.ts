import { test, expect } from './fixtures';

test.use({ motion: 'full' });

test('the dropdown shrinks without clipping the bottom row or bouncing on empty', async ({
  app,
  page,
}) => {
  await app.open();
  await app.select(['CS 3733', 'CS 4241']);
  await page.locator('#selected-courses-header').click();
  await app.settled();

  const list = page.locator('#selected-courses-list');
  const remove = list.getByRole('button', {
    name: /^Remove .* from selection$/,
  });
  for (const count of [2, 1]) {
    await expect(remove).toHaveCount(count);
    const { overflow, rebound } = await remove
      .last()
      .evaluate(async (button: HTMLButtonElement) => {
        const row = button.closest('div[data-course-id]')!;
        const panel = row.closest('#selected-courses-list')!;
        let lowest = panel.getBoundingClientRect().height;
        let overflow = 0;
        let rebound = 0;
        button.click();
        while (row.isConnected) {
          await new Promise(requestAnimationFrame);
          const { height, bottom } = panel.getBoundingClientRect();
          lowest = Math.min(lowest, height);
          rebound = Math.max(rebound, height - lowest);
          overflow = Math.max(
            overflow,
            row.getBoundingClientRect().bottom - bottom,
          );
        }
        return { overflow, rebound };
      });
    // Animated borders round to whole CSS pixels.
    expect(overflow).toBeLessThanOrEqual(1);
    expect(rebound).toBeLessThanOrEqual(1);
  }
  await expect(list).toHaveText('No courses selected yet');
});
