import { test, expect } from './fixtures';

/**
 * A saved active-schedule id whose schedule is gone, which reloading during
 * the first-visit tutorial leaves behind (tutorial schedules are never
 * loaded back), must not survive the load.
 */

test('a stale active schedule id falls back to a real schedule', async ({
  app,
  page,
}) => {
  await app.open();
  const realId = await page.evaluate(
    () =>
      (
        window as any
      ).services.scheduleManagementService.getActiveScheduleId() as string,
  );
  // Let the default schedule's save land, then point the saved id at a
  // schedule that will not be loaded.
  await page.waitForTimeout(500);
  await page.evaluate(() =>
    localStorage.setItem('wpi-planner-active-schedule-id', 'tutorial_1_stale'),
  );

  await app.reload();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as any).services.profileStateManager.getActiveSchedule()
            ?.id ?? null,
      ),
    )
    .toBe(realId);
  // The fixture also fails the test on the health check's warning.
});
