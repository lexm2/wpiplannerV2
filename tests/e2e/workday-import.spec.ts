import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import {
  DEGREE_FIXTURE,
  PDF_JS_NOISE,
  importRecord,
  loadApp,
  schedule,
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
  const bytes = [...readFileSync(DEGREE_FIXTURE)];
  const dataTransfer = await page.evaluateHandle(content => {
    const data = new DataTransfer();
    data.items.add(
      new File([new Uint8Array(content)], 'View_My_Progress.xlsx'),
    );
    return data;
  }, bytes);
  const target = page.locator(on);
  await target.dispatchEvent('dragenter', { dataTransfer });
  await target.dispatchEvent('dragover', { dataTransfer });
  await expect(
    page.locator('.file-drop-overlay, .modal-drop-overlay'),
  ).toBeVisible();
  await target.dispatchEvent('drop', { dataTransfer });
}

const schedules = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).services.scheduleManagementService;
    return {
      active: s.getActiveSchedule()?.name,
      all: s.getAllSchedules().map((x: any) => ({
        name: x.name,
        year: x.year,
        courses: x.selectedCourses.map((c: any) => [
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

for (const [tab, target] of [
  ['planner', '#planner-page main'],
  ['schedule', '.schedule-main'],
  ['degree', '#degree-page'],
] as const)
  test(
    `a file dropped on the ${tab} page becomes a schedule`,
    { tag: tab === 'planner' ? '@quick' : [] },
    async ({ page }) => {
      await loadApp(page);
      await schedule(page, []);
      await page.click(`#${tab}-tab`);
      await dropFile(page, target);
      await expect(result(page)).toContainText(`a new schedule, "${NAME}"`);
      await expect(result(page)).toContainText('pick sections for it');
      await page.getByRole('button', { name: 'Got it' }).click();
      const now = await schedules(page);
      expect(now.active).toBe(NAME);
      expect(now.all).toContainEqual(IMPORTED);

      // The same file fills the Degree sheet.
      await page.click('#degree-tab');
      await sheetShown(page);
      await expect(page.locator('.sheet-course').first()).toBeVisible();
    },
  );

test('Import in the Schedules window takes a Workday file, and again', async ({
  page,
}) => {
  await loadApp(page);
  await schedule(page, ['CS 3733']);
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

test('a file dropped on the Schedules window is imported once', async ({
  page,
}) => {
  await loadApp(page);
  await schedule(page, []);
  await page.click('#schedule-picker-btn');
  await dropFile(page, '[data-modal-type="schedule-picker"] .modal-dialog');
  await expect(result(page)).toContainText('a new schedule');
  expect(
    (await schedules(page)).all.filter((s: any) =>
      s.name.startsWith('Workday'),
    ),
  ).toHaveLength(1);
});

test('importing on the Degree page leaves the open schedule on the sheet', async ({
  page,
}) => {
  await loadApp(page);
  await schedule(page, ['CS 3733']);
  await page.click('#degree-tab');
  await sheetShown(page);
  await importRecord(page);
  await expect(tile(page, 'CS 3733')).toBeVisible();
  const now = await schedules(page);
  expect(now.active).not.toBe(NAME);
  expect(now.all).toContainEqual(IMPORTED);
});

test('a bad file says so away from the Degree page', async ({ page }) => {
  await loadApp(page);
  const dataTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['nope'], 'notes.xlsx'));
    return data;
  });
  await page
    .locator('#planner-page main')
    .dispatchEvent('drop', { dataTransfer });
  await expect(page.locator('.error-banner-message')).toContainText(
    /Import failed: .*not a readable Excel/,
  );
});

test('Auto-Schedule starts from the term Workday names', async ({ page }) => {
  await loadApp(page);
  await schedule(page, []);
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
