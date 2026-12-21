import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';
import { dragFiles } from './interactions';
import type { Page } from '@playwright/test';
import {
  DEGREE_FIXTURE,
  PDF_JS_NOISE,
  importRecord,
  sheetShown,
  tile,
} from './degreePage';

/**
 * A Workday progress export as a schedule. The sample's one course of the
 * catalog's year is CS 2022, in A term 2026, which has several discussions.
 */

test.use({ expectedConsole: PDF_JS_NOISE });

const NAME = 'Workday 2026-27';
const result = (page: Page) =>
  page.locator('[data-modal-type="degree-import-warning"]');

async function dropFile(page: Page, on: string): Promise<void> {
  const drag = await dragFiles(page.locator(on), [
    { name: 'View_My_Progress.xlsx', content: readFileSync(DEGREE_FIXTURE) },
  ]);
  await drag.over();
  await expect(
    page.locator('.file-drop-overlay, .modal-drop-overlay'),
  ).toBeVisible();
  await drag.drop();
}

const schedules = (page: Page) =>
  page.evaluate(() => {
    const s = window.services.scheduleManagementService;
    return {
      active: s.getActiveSchedule()?.name,
      all: s.getAllSchedules().map(x => ({
        name: x.name,
        year: x.year,
        courses: x.selectedCourses.map(c => [
          c.course.id,
          c.allowedTerms ?? null,
        ]),
      })),
    };
  });

const IMPORTED = {
  name: NAME,
  year: 2026,
  courses: [['CS-2022-2026', ['A']]],
};

// One handler on the document body takes a drop on every page, so these two
// stand for the schedule page as well.
for (const [tab, target] of [
  ['planner', '#planner-page main'],
  ['degree', '#degree-page'],
] as const)
  test(`a file dropped on the ${tab} page becomes a schedule`, async ({
    app,
    page,
  }) => {
    await app.open();
    await page.click(`#${tab}-tab`);
    await dropFile(page, target);
    await expect(result(page)).toContainText(`a new schedule, "${NAME}"`);
    await expect(result(page)).toContainText(
      'pick sections for CS 2022 (A Term)',
    );
    await page.getByRole('button', { name: 'Got it' }).click();
    const now = await schedules(page);
    expect(now.active).toBe(NAME);
    expect(now.all).toContainEqual(IMPORTED);

    // The same file fills the Degree sheet.
    await page.click('#degree-tab');
    await sheetShown(page);
    await expect(page.locator('.sheet-course').first()).toBeVisible();
  });

test('Import in the Schedules window takes a Workday file, and again', async ({
  app,
  page,
}) => {
  await app.open();
  await app.select(['CS 3733']);
  for (const says of ['a new schedule', 'were already in']) {
    await page.click('#schedule-picker-btn');
    const chooser = page.waitForEvent('filechooser');
    await page.click('#import-schedule-btn');
    await (await chooser).setFiles(DEGREE_FIXTURE);
    await expect(result(page)).toContainText(says);
    await page.getByRole('button', { name: 'Got it' }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal-backdrop')).toHaveCount(0);
  }
  const now = await schedules(page);
  expect(now.active).toBe(NAME);
  expect(now.all).toHaveLength(2);
  expect(now.all).toContainEqual(IMPORTED);
});

test('re-import after a rename and reload keeps the Workday schedule', async ({
  app,
  page,
}) => {
  await app.open();
  await dropFile(page, '#planner-page main');
  await result(page).getByRole('button', { name: 'Got it' }).click();
  const renamed = await page.evaluate(async () => {
    const schedules = window.services.scheduleManagementService;
    return (
      await schedules.renameSchedule(
        schedules.getActiveSchedule()!.id,
        'Junior year',
      )
    ).success;
  });
  expect(renamed).toBe(true);
  await app.saved();
  await app.reload();
  expect((await schedules(page)).active).toBe('Junior year');
  await dropFile(page, '#planner-page main');
  await expect(result(page)).toContainText('were already in "Junior year"');
  const now = await schedules(page);
  expect(now.all).toHaveLength(2);
  expect(now.active).toBe('Junior year');
});

test('an import from another page opens the sheet its file calls for', async ({
  app,
  page,
}) => {
  await app.open();
  await page.click('#degree-tab');
  await sheetShown(page);
  const year = page.locator('.sheet-picker .picker-trigger').last();
  await year.click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '2027', exact: true })
    .click();
  await expect(year).toHaveText('2027');

  // Reloaded, so the list of sheets isn't there until the import asks for it.
  await app.reload();
  await page.click('#planner-tab');
  await dropFile(page, '#planner-page main');
  await expect(result(page)).toContainText(
    'Computer Science sheet for the class of 2029',
  );
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.click('#degree-tab');
  await sheetShown(page);
  await expect(year).toHaveText('2029');

  // A sheet picked after an import outlasts importing the same file again.
  await year.click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '2027', exact: true })
    .click();
  await page.click('#planner-tab');
  await dropFile(page, '#planner-page main');
  await expect(result(page)).toContainText('class of 2027, which you picked');
});

test('a file dropped on the Schedules window is imported once', async ({
  app,
  page,
}) => {
  await app.open();
  await page.click('#schedule-picker-btn');
  await dropFile(page, '[data-modal-type="schedule-picker"] .modal-dialog');
  await expect(result(page)).toContainText('a new schedule');
  expect(
    (await schedules(page)).all.filter(s => s.name.startsWith('Workday')),
  ).toHaveLength(1);
});

test('importing on the Degree page leaves the open schedule on the sheet', async ({
  app,
  page,
}) => {
  await app.open();
  await app.select(['CS 3733']);
  await page.click('#degree-tab');
  await sheetShown(page);
  await importRecord(page);
  await expect(tile(page, 'CS 3733')).toBeVisible();
  const now = await schedules(page);
  expect(now.active).not.toBe(NAME);
  expect(now.all).toContainEqual(IMPORTED);
});

test('a bad file says so away from the Degree page', async ({ app, page }) => {
  await app.open();
  const drag = await dragFiles(page.locator('#planner-page main'), [
    { name: 'notes.xlsx', content: 'nope' },
  ]);
  await drag.drop();
  await expect(page.locator('.error-banner-message')).toContainText(
    /Import failed: .*not a readable Excel/,
  );
});

test('Auto-Schedule starts from the term Workday names', async ({
  app,
  page,
}) => {
  await app.open();
  await dropFile(page, '#planner-page main');
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.click('#schedule-tab');
  await expect(page.locator('#schedule-page .incomplete-label')).toHaveText(
    'Pick sections (A term)',
  );
  await page.click('#auto-schedule-btn');
  const terms = page.locator(
    '[data-modal-type="auto-schedule-intro"] button[data-term]',
  );
  await expect(terms).toHaveCount(4);
  await expect(terms.and(page.locator('[aria-pressed="true"]'))).toHaveText(
    'A',
  );
});

for (const step of ['save record', 'add courses', 'open schedule'] as const) {
  test.describe(`Workday import cannot ${step}`, () => {
    if (step === 'save record')
      test.use({ expectedConsole: /localStorage write failed: Error/ });
    test('reports the failure without a completion dialog', async ({
      app,
      page,
    }) => {
      await app.open();
      await page.evaluate(failure => {
        const schedules = window.services.scheduleManagementService;
        if (failure === 'save record') {
          // Forward other writes with their original Storage receiver.
          // eslint-disable-next-line @typescript-eslint/unbound-method
          const setItem = Storage.prototype.setItem;
          Storage.prototype.setItem = function (key, value) {
            if (key === 'wpi-planner-degree-record')
              throw new Error('Storage full');
            setItem.call(this, key, value);
          };
        } else if (failure === 'add courses') {
          schedules.addImportedCourses = () =>
            Promise.resolve({
              success: false,
              error: 'Schedule unavailable',
              added: [],
              isNew: false,
            });
        } else {
          schedules.setActiveSchedule = () =>
            Promise.resolve({
              success: false,
              error: 'Cannot switch schedules',
            });
        }
      }, step);
      await dropFile(page, '#planner-page main');
      const banner = page.locator('.error-banner-message');
      await expect(banner).toContainText('Import failed');
      await expect(banner).toContainText(
        {
          'save record': 'Storage full',
          'add courses': 'Schedule unavailable',
          'open schedule': 'Cannot switch schedules',
        }[step],
      );
      await expect(result(page)).toHaveCount(0);
      if (step === 'save record')
        expect((await schedules(page)).all).not.toContainEqual(IMPORTED);
    });
  });
}
