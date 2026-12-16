import { test, expect } from './fixtures';
import { PDF_JS_NOISE } from './degreePage';
import {
  SKIP,
  firstVisit,
  returningStudent,
  startFromMenu,
  currentStep,
  doStep,
  walkTo,
  filters,
  saveRanking,
  schedules,
} from './tutorialExpect';
import { DEFAULT_RANKING_PREFERENCES } from '../../src/services/scheduling/rankingPreferences';

/**
 * What a run hands back: the student's own filters, preferences, schedules and
 * saved work come out of a tutorial as they went in, however it ends.
 */

test.use({ viewport: { width: 1280, height: 800 } });

test.describe('from the Degree page', () => {
  test.use({ expectedConsole: PDF_JS_NOISE });

  test('hands back the student’s filters, search and page', async ({
    app,
    page,
  }) => {
    await returningStudent(app, page);
    await page.fill('.search-input-wrapper input', 'calculus');
    await page.evaluate(() =>
      window.services.filterService.addFilter('term', {
        terms: ['A'],
      }),
    );
    await expect
      .poll(async () => (await filters(page)).searchText?.query)
      .toBe('calculus');
    await page.click('#degree-tab');
    const before = await filters(page);

    await startFromMenu(page, 'welcome');
    // Their search would otherwise hide the very course the step points at.
    await walkTo(page, 'welcome#2');
    await expect(
      page.locator((await currentStep(page))!.selector),
    ).toBeVisible();

    await page.click(SKIP);
    await expect(page.locator(SKIP)).toHaveCount(0);
    await expect.poll(() => filters(page)).toEqual(before);
    await expect(page.locator('.search-input-wrapper input')).toHaveValue(
      'calculus',
    );
    await expect(page.locator('#degree-tab')).toHaveClass(/active/);
    expect((await schedules(page)).active).toBe('My Real Plan');
  });
});

test('a tutorial leaves the student’s saved preferences alone', async ({
  app,
  page,
}) => {
  const saved = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('wpi-planner-preferences') ?? '{}')
          .autoSchedule?.earlyClasses?.importance,
    );
  const live = () =>
    page.evaluate(
      () =>
        window.services.profileStateManager.getPreferences().autoSchedule
          ?.earlyClasses?.importance,
    );
  const earlyHigh = page.locator(
    '[data-ranking="earlyClasses"] input[value="high"]',
  );

  await returningStudent(app, page);
  await saveRanking(page, {
    earlyClasses: {
      ...DEFAULT_RANKING_PREFERENCES.earlyClasses,
      importance: 'low',
    },
  });
  await expect.poll(saved).toBe('low');

  await startFromMenu(page, 'autoSchedule');
  await walkTo(page, 'autoSchedule#4');
  await doStep(page);
  await expect(earlyHigh).toBeChecked();
  // A save that was coming would be pending by now.
  await app.saved();
  expect(await saved()).toBe('low');
  expect(await live()).toBe('low');

  await page.click(SKIP);
  await expect(page.locator(SKIP)).toHaveCount(0);
  expect(await saved()).toBe('low');
  expect(await live()).toBe('low');

  await startFromMenu(page, 'autoSchedule');
  await walkTo(page, 'autoSchedule#4');
  await doStep(page);
  await expect(earlyHigh).toBeChecked();
  await app.reload();
  await expect.poll(live).toBe('low');
});

test('what the student saves during a tutorial stays saved', async ({
  app,
  page,
}) => {
  await firstVisit(app, page);
  await page.evaluate(() => window.services.themeManager.setTheme('wpi-light'));
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('wpi-planner-preferences') ?? '{}')
            .theme,
      ),
    )
    .toBe('wpi-light');
});

test('a schedule the student named Tutorial is theirs', async ({
  app,
  page,
}) => {
  await returningStudent(app, page);
  await page.evaluate(async () => {
    const m = window.services.scheduleManagementService;
    await m.createNewSchedule('Tutorial');
    await m.createNewSchedule('Tutorial (study blocks)');
  });

  await startFromMenu(page, 'welcome');
  await page.click(SKIP);
  await expect(page.locator(SKIP)).toHaveCount(0);

  await expect
    .poll(async () => (await schedules(page)).names)
    .toEqual([
      'My Schedule',
      'My Real Plan',
      'Tutorial',
      'Tutorial (study blocks)',
    ]);
});

test('undo stays out of the tutorial, during and after', async ({
  app,
  page,
}) => {
  await returningStudent(app, page);
  await startFromMenu(page, 'welcome');
  await walkTo(page, 'welcome#6');

  await expect(page.locator('#undo-btn')).toBeDisabled();
  await page.keyboard.press('Control+z');
  await expect(
    page.locator('.schedule-course-item[data-course-id="TUT-2001"]'),
  ).toBeVisible();

  await page.click(SKIP);
  await expect(page.locator(SKIP)).toHaveCount(0);
  // Undoing past the end would bring the tutorial's schedule back to life.
  await expect
    .poll(() =>
      page.evaluate(() => window.services.profileStateManager.canUndo()),
    )
    .toBe(false);
});

test('creating a schedule at the end lands on it', async ({ app, page }) => {
  await firstVisit(app, page);
  await startFromMenu(page, 'schedules');
  await walkTo(page, 'schedules#3');

  await page.click('#new-schedule-btn');
  await page.getByPlaceholder('Schedule name').fill('Fall plan');
  await page.keyboard.press('Enter');

  await expect(page.locator(SKIP)).toHaveCount(0);
  await expect
    .poll(() => schedules(page))
    .toEqual({ names: ['My Schedule', 'Fall plan'], active: 'Fall plan' });
});

test('picking another schedule mid-tutorial stays on it', async ({
  app,
  page,
}) => {
  await returningStudent(app, page);
  await startFromMenu(page, 'schedules');
  await doStep(page);

  await page
    .locator('.schedule-picker-modal-dialog .schedule-list')
    .getByText('My Schedule')
    .click();

  await expect(page.locator(SKIP)).toHaveCount(0);
  await expect
    .poll(() => schedules(page))
    .toEqual({ names: ['My Schedule', 'My Real Plan'], active: 'My Schedule' });
});

test('deleting their only schedule mid-tutorial still leaves them one', async ({
  app,
  page,
}) => {
  await firstVisit(app, page);
  await page.evaluate(async () => {
    const m = window.services.scheduleManagementService;
    const mine = m.getAllSchedules().find(s => !s.id.startsWith('tutorial_'));
    if (!mine) throw new Error('The student has no schedule of their own');
    await m.deleteSchedule(mine.id, { force: true });
  });

  await page.click(SKIP);
  await expect(page.locator(SKIP)).toHaveCount(0);
  await expect
    .poll(() => schedules(page))
    .toEqual({ names: ['My Schedule'], active: 'My Schedule' });
});

test('a reload mid-tutorial leaves no trace', async ({ app, page }) => {
  await returningStudent(app, page);
  await startFromMenu(page, 'welcome');
  await walkTo(page, 'welcome#4');

  // What older builds wrote: a saved tutorial schedule.
  await page.evaluate(async () => {
    const schedule = window.services.profileStateManager.getAllSchedules()[0];
    const open = indexedDB.open('wpi-planner-db');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(new Error('The database would not open'));
    });
    // The row an older build left, written under the name the app reads back.
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('schedules', 'readwrite');
      tx.objectStore('schedules').put({
        ...schedule,
        id: 'tutorial_old',
        name: 'Tutorial',
        timestamp: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error('The old schedule was not written'));
    });
    db.close();
  });

  await app.reload();

  await expect
    .poll(() => schedules(page))
    .toEqual({
      names: ['My Schedule', 'My Real Plan'],
      active: 'My Real Plan',
    });
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const db: IDBDatabase = await new Promise(resolve => {
          const open = indexedDB.open('wpi-planner-db');
          open.onsuccess = () => resolve(open.result);
        });
        const keys: string[] = await new Promise(resolve => {
          const all = db
            .transaction('schedules')
            .objectStore('schedules')
            .getAllKeys();
          all.onsuccess = () => resolve(all.result as string[]);
        });
        db.close();
        return keys.filter(k => k.startsWith('tutorial_'));
      }),
    )
    .toEqual([]);
});
