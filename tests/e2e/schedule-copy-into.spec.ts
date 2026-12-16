import { test, expect, type Page, type App } from './fixtures';
import type { Locator } from '@playwright/test';

/**
 * "Copy Into" in the schedule picker: pick a source schedule, then click the
 * schedule to merge its courses into.
 */

const PICKER = '[data-modal-type="schedule-picker"]';

/**
 * Two schedules sharing one course: "First" (active) holds courses 0 and 1,
 * "Second" holds 1 and 2. Course 3 is left unselected for tests that need a
 * fresh edit. Returns the ids involved.
 */
async function seed(app: App, page: Page) {
  await app.open();

  return page.evaluate(async () => {
    const svc = window.services;
    const sms = svc.scheduleManagementService;
    const sel = svc.courseSelectionService;

    const courses = svc.courseDataService
      .getAllDepartments()
      .flatMap(d => d.courses)
      .slice(0, 4);

    const firstId = sms.getActiveScheduleId();
    if (!firstId) throw new Error('There is no active schedule');
    await sms.renameSchedule(firstId, 'First');
    await sel.selectCourse(courses[0]);
    await sel.selectCourse(courses[1]);

    const created = await sms.createNewSchedule('Second');
    const secondId = created.schedule?.id;
    if (!secondId) throw new Error('The second schedule was not created');
    await sel.selectCourse(courses[1]);
    await sel.selectCourse(courses[2]);

    await sms.setActiveSchedule(firstId);
    return {
      firstId,
      secondId,
      courseIds: courses.map(c => c.id),
    };
  });
}

async function courseIdsOf(page: Page, scheduleId: string) {
  return page.evaluate(id => {
    const sms = window.services.scheduleManagementService;
    return (sms.getScheduleById(id)?.selectedCourses ?? [])
      .map(sc => sc.course.id)
      .sort();
  }, scheduleId);
}

const row = (page: Page, id: string) =>
  page.locator(`${PICKER} .schedule-item[data-schedule-id="${id}"]`);

/** Copy Into lives in a row's ⋮ menu. */
async function chooseCopyInto(rowLoc: Locator): Promise<void> {
  await rowLoc.getByTitle('More options').click();
  await rowLoc.getByRole('menuitem', { name: 'Copy Into' }).click();
}

test('copies one schedule into another without duplicating shared courses', async ({
  app,
  page,
}) => {
  const { firstId, secondId, courseIds } = await seed(app, page);

  await page.click('#schedule-picker-btn');
  await chooseCopyInto(row(page, secondId));

  const banner = page.locator(`${PICKER} .schedule-copy-banner`);
  await expect(banner).toContainText('Second');
  await expect(row(page, firstId)).toContainText('Copy here');

  await row(page, firstId).click();
  await expect(banner).toBeHidden();
  await expect(row(page, firstId)).toContainText('3 courses');

  expect(await courseIdsOf(page, firstId)).toEqual(
    courseIds.slice(0, 3).sort(),
  );
  // The source is left as it was.
  expect(await courseIdsOf(page, secondId)).toEqual(
    [courseIds[1], courseIds[2]].sort(),
  );

  // First is the active schedule, so the live selection picks up the copy.
  const live = await page.evaluate(() =>
    window.services.courseSelectionService
      .getSelectedCourses()
      .map(sc => sc.course.id)
      .sort(),
  );
  expect(live).toEqual(courseIds.slice(0, 3).sort());
});

test('Cancel or Escape leaves copy mode without copying or switching', async ({
  app,
  page,
}) => {
  const { firstId, secondId, courseIds } = await seed(app, page);

  await page.click('#schedule-picker-btn');
  await chooseCopyInto(row(page, firstId));

  // Clicking the source itself does nothing.
  await row(page, firstId).click();
  const banner = page.locator(`${PICKER} .schedule-copy-banner`);
  await expect(banner).toBeVisible();

  await banner.getByRole('button', { name: 'Cancel' }).click();
  await expect(banner).toBeHidden();

  // Escape cancels it as well, without closing the picker.
  await chooseCopyInto(row(page, firstId));
  await expect(banner).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(banner).toBeHidden();
  await expect(page.locator(PICKER)).toBeVisible();

  expect(await courseIdsOf(page, secondId)).toEqual(
    [courseIds[1], courseIds[2]].sort(),
  );
  const active = await page.evaluate(() =>
    window.services.scheduleManagementService.getActiveScheduleId(),
  );
  expect(active).toBe(firstId);

  await page.keyboard.press('Escape');
  await expect(page.locator(PICKER)).toBeHidden();
});

async function undo(page: Page): Promise<void> {
  await page.evaluate(() => window.services.profileStateManager.undo());
}

test('a copy into the active schedule is one undo step and keeps earlier history', async ({
  app,
  page,
}) => {
  const { firstId, secondId, courseIds } = await seed(app, page);
  // An edit made before the copy, which the copy must not wipe out.
  await page.evaluate(async id => {
    const svc = window.services;
    const course = svc.courseDataService
      .getAllDepartments()
      .flatMap(d => d.courses)
      .find(c => c.id === id);
    if (!course) throw new Error(`No course ${id}`);
    await svc.courseSelectionService.selectCourse(course);
  }, courseIds[3]);

  await page.click('#schedule-picker-btn');
  await chooseCopyInto(row(page, secondId));
  await row(page, firstId).click();
  await expect(row(page, firstId)).toContainText('4 courses');
  await expect(page.locator('#undo-btn')).toBeEnabled();

  await undo(page);
  expect(await courseIdsOf(page, firstId)).toEqual(
    [courseIds[0], courseIds[1], courseIds[3]].sort(),
  );
  await undo(page);
  expect(await courseIdsOf(page, firstId)).toEqual(
    [courseIds[0], courseIds[1]].sort(),
  );
});

test('a copy into an inactive schedule is undone by one undo', async ({
  app,
  page,
}) => {
  const { firstId, secondId, courseIds } = await seed(app, page);

  await page.click('#schedule-picker-btn');
  await chooseCopyInto(row(page, firstId));
  await row(page, secondId).click();
  await expect(row(page, secondId)).toContainText('3 courses');

  await undo(page);
  expect(await courseIdsOf(page, secondId)).toEqual(
    [courseIds[1], courseIds[2]].sort(),
  );
});

test('copy mode ends if the source schedule goes away', async ({
  app,
  page,
}) => {
  const { firstId } = await seed(app, page);

  await page.click('#schedule-picker-btn');
  await row(page, firstId).getByRole('button', { name: 'Duplicate' }).click();
  const copy = page.locator(`${PICKER} .schedule-item`, {
    hasText: 'First (Copy)',
  });
  await chooseCopyInto(copy);
  await expect(page.locator(`${PICKER} .schedule-copy-banner`)).toBeVisible();

  // Undo the duplicate out from under copy mode.
  for (let i = 0; i < 3 && (await copy.count()) > 0; i++) await undo(page);
  await expect(copy).toHaveCount(0);

  await expect(page.locator(PICKER)).not.toContainText('Copy here');
  await expect(
    row(page, firstId).getByRole('button', { name: 'Rename' }),
  ).toBeVisible();
});

test('copy mode works from the keyboard', async ({ app, page }) => {
  const { firstId, secondId, courseIds } = await seed(app, page);
  await page.click('#schedule-picker-btn');

  await row(page, secondId).getByTitle('More options').focus();
  await page.keyboard.press('Enter');
  await row(page, secondId)
    .getByRole('menuitem', { name: 'Copy Into' })
    .focus();
  await page.keyboard.press('Enter');

  // Focus lands on a target, not on <body>.
  const target = row(page, firstId).getByRole('button', { name: /Copy here/ });
  await expect(target).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.locator(`${PICKER} .schedule-copy-banner`)).toBeHidden();
  expect(await courseIdsOf(page, firstId)).toEqual(
    [courseIds[0], courseIds[1], courseIds[2]].sort(),
  );
});

test.describe('narrow window', () => {
  test.use({ viewport: { width: 1000, height: 700 } });

  test('the More options menu stays inside the window', async ({
    app,
    page,
  }) => {
    await seed(app, page);
    await page.evaluate(async () => {
      const sms = window.services.scheduleManagementService;
      for (let i = 0; i < 5; i++)
        await sms.createNewSchedule(`Extra ${i}`, { autoActivate: false });
    });

    await page.click('#settings-menu-btn');
    await page
      .locator('#settings-dropdown-menu .settings-menu-item')
      .first()
      .click();

    const rows = page.locator(`${PICKER} .schedule-item`);
    await expect(rows).toHaveCount(7);
    for (let i = 0; i < 7; i++) {
      const more = rows.nth(i).getByTitle('More options');
      await more.scrollIntoViewIfNeeded();
      await more.click();
      const menu = rows.nth(i).locator('[data-visible="true"]');
      const box = await menu.boundingBox();
      expect(box, `row ${i} menu`).not.toBeNull();
      expect(box!.y, `row ${i} menu top`).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height, `row ${i} menu bottom`).toBeLessThanOrEqual(
        700,
      );
      expect(box!.x + box!.width, `row ${i} menu right`).toBeLessThanOrEqual(
        1000,
      );
      // A second click on the same button closes it.
      await more.click();
    }
  });
});
