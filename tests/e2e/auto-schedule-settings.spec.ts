import { test, expect, type Locator } from './fixtures';
import { DayOfWeek } from '../../src/types/types';
import {
  weeklyEvent,
  selectCourses,
  COURSES,
  openSettings,
  rankingRow,
  setEarlyClasses,
} from './autoSchedulePage';

/**
 * What Auto-Schedule offers before it runs: the intro, the ranking rows and the
 * filters, and what they remember.
 */

test('the intro offers a semester-only course its F term', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, ['AE 601']);
  await page.click('#auto-schedule-btn');

  const card = page
    .locator('[data-modal-type="auto-schedule-intro"] .as-course-card')
    .filter({ has: page.locator('.as-course-code', { hasText: 'AE601' }) });
  const fall = card.locator('[data-term-badge][data-term="F"]');
  await expect(fall).toHaveCount(1);
  await expect(fall).not.toHaveClass(/unavailable/);
  await expect(fall).toHaveClass(/selected/);

  // Its only term: deselecting it leaves the course out.
  await fall.click();
  await expect(fall).not.toHaveClass(/selected/);
  await expect(card).not.toHaveClass(/(^|\s)selected(\s|$)/);
});

test('a ranking row shows its options only while not Off, on the hourly class grid', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, ['CS 2102']);
  await openSettings(page);
  const row = rankingRow(page, 'earlyClasses');
  await expect(row.getByRole('combobox')).toHaveCount(0);

  await row.getByRole('radio', { name: 'Low' }).check();
  await expect(row.getByRole('combobox')).toHaveCount(1);

  await row.getByRole('radio', { name: 'Off' }).check();
  await expect(row.getByRole('combobox')).toHaveCount(0);

  // The time settings offer what the hourly class grid can give.
  const options = (row: Locator, index: number) =>
    row.getByRole('combobox').nth(index).locator('option').allTextContents();
  const gaps = rankingRow(page, 'gaps');
  expect(await options(gaps, 0)).toEqual([
    'Back to back',
    '1 free hour',
    '2 free hours',
  ]);
  expect(await options(gaps, 1)).toEqual([
    'Back to back',
    '1 free hour',
    '2 free hours',
    '3 free hours',
    '4 free hours',
  ]);

  const lunch = rankingRow(page, 'lunch');
  await lunch.getByRole('radio', { name: 'Low' }).check();
  expect(await options(lunch, 0)).toEqual(['1 hour', '2 hours']);
  const times = await lunch
    .getByRole('combobox')
    .nth(1)
    .locator('option')
    .evaluateAll(all => all.map(o => (o as HTMLOptionElement).value));
  expect(times.length).toBeGreaterThan(0);
  expect(times.every(t => t.endsWith(':00'))).toBe(true);
});

test('the filters in the settings stay folded until opened, then stay open', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, ['CS 2102']);
  await openSettings(page);
  const toggle = page.locator('#auto-schedule-filters-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#available-only-filter')).toHaveCount(0);

  await toggle.click();
  await page.check('#available-only-filter');
  await expect(toggle).toContainText('active');

  await page.keyboard.press('Escape');
  await page.click('#auto-schedule-btn');
  await page.click(
    '[data-modal-type="auto-schedule-intro"] [data-action="next"]',
  );
  await expect(page.locator('#available-only-filter')).toBeChecked();
});

test('ranking preferences persist across a reload', async ({ app, page }) => {
  await app.open();
  await selectCourses(app, page, ['CS 2102']);
  await openSettings(page);
  await setEarlyClasses(page, '10:00');

  const stored = () =>
    page.evaluate(
      () =>
        window.services.profileStateManager.getPreferences().autoSchedule
          ?.earlyClasses,
    );
  await expect.poll(stored).toEqual({ importance: 'high', before: '10:00' });

  await app.reload();
  await page.click('#schedule-tab');
  await openSettings(page);
  const row = rankingRow(page, 'earlyClasses');
  await expect(row.getByRole('radio', { name: 'High' })).toBeChecked();
  await expect(row.getByRole('combobox')).toHaveValue('10:00');
  // Reset appears once something differs from the defaults, and restores them.
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(row.getByRole('radio', { name: 'Off' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Reset' })).toHaveCount(0);
});

test('the folded Filters badge counts only what Auto-Schedule honours', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, COURSES);
  await page.evaluate(() => {
    const f = window.services.filterService;
    f.addFilter('courseLevel', { min: 4, max: 4 });
    f.addFilter('periodConflict', {
      avoidConflicts: false,
      blockedSlots: [],
      semesterSpansQuarters: true,
    });
  });
  await openSettings(page);
  const toggle = page.locator('#auto-schedule-filters-toggle');
  await expect(toggle).not.toContainText('active');
  // The course-list-only filters are not offered here at all.
  await expect(page.locator('#modal-primary-btn')).toBeVisible();
  await expect(page.getByText('Course Level')).toHaveCount(0);
  await expect(page.getByText('Credit Hours')).toHaveCount(0);
  await expect(page.locator('.filter-preview')).not.toContainText('0 sections');
});

test('opting out of keeping clear of events shows in the folded badge and Clear All undoes it', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, ['CS 2102']);
  await app.setEvents([weeklyEvent('1', 'Work', [DayOfWeek.MONDAY], 9, 11)]);
  await openSettings(page);
  const toggle = page.locator('#auto-schedule-filters-toggle');
  await toggle.click();
  await page.uncheck('#keep-clear-of-events');
  await toggle.click();
  await expect(toggle).toContainText('1 active');

  await page.getByRole('button', { name: 'Clear All' }).click();
  await expect(toggle).not.toContainText('active');
  await toggle.click();
  await expect(page.locator('#keep-clear-of-events')).toBeChecked();
});
