import { test, expect, type Page } from './fixtures';
import { fileURLToPath } from 'node:url';

/**
 * Planning ahead from the tracking sheet: what the schedule adds to the
 * summary once placed, and browsing the planner for one empty slot.
 */

const fixture = fileURLToPath(
  new URL('../fixtures/academic-progress-sample.xlsx', import.meta.url),
);

test.use({ viewport: { width: 1280, height: 800 } });

/** The active schedule holding `codes`, then the Degree page with the fixture imported. */
async function setup(page: Page, codes: string[]): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
  await page.goto('/');
  await page.waitForFunction(
    () =>
      (window as any).services?.courseDataService?.getAllDepartments()?.length >
      0,
    undefined,
    { timeout: 30000 },
  );
  await page.evaluate(async picks => {
    const s = (window as any).services;
    await s.scheduleManagementService.initialize();
    for (const code of picks) {
      const [dept, num] = code.split(' ');
      const course = s.courseDataService
        .getAllDepartments()
        .find((d: any) => d.abbreviation === dept)
        .courses.find((c: any) => c.number === num);
      await s.courseSelectionService.selectCourse(course);
    }
  }, codes);
  await page.click('#degree-tab');
  await page.setInputFiles('#degree-import-file', fixture);
  const warning = page.locator('[data-modal-type="degree-import-warning"]');
  await warning.getByRole('button', { name: 'Got it' }).click();
  await warning.waitFor({ state: 'detached' });
  await expect(page.locator('.sheet-title')).toContainText('COMPUTER SCIENCE');
}

const slot = (page: Page, key: string) =>
  page.locator(`.sheet-slot[data-slot-key="${key}"]`);
const scheduledStat = (page: Page) =>
  page
    .locator('.degree-stat')
    .filter({ hasText: 'scheduled' })
    .locator('.degree-stat-value');
const listedCodes = (page: Page) =>
  page
    .locator('#course-container [data-course-id]')
    .evaluateAll(els => [
      ...new Set(
        els.map(e =>
          (e.getAttribute('data-course-id') ?? '').replace(/-\d+$/, ''),
        ),
      ),
    ]);
const criteria = (page: Page) =>
  page.evaluate(
    () =>
      (window as any).services.filterService.getCriteria('degreeBucket') as
        { excludedCourses: string[]; label?: string } | undefined,
  );

test('a placed schedule course counts toward the summary', async ({ page }) => {
  await setup(page, ['CS 3733']);
  await expect(scheduledStat(page)).toHaveText('0');
  await page
    .locator('.degree-rail .course-tile', { hasText: 'CS 3733' })
    .locator('.assign-menu-trigger')
    .click();
  await page
    .locator('.assign-menu-section', { hasText: 'COMPUTER SCIENCE' })
    .click();
  await expect(scheduledStat(page)).toHaveText('3');
});

test("an empty slot's browse button filters the planner to that slot and says so", async ({
  page,
}) => {
  await setup(page, ['CS 4120']);
  const theory = slot(page, '23');
  await theory.scrollIntoViewIfNeeded();
  await theory.locator('.sheet-slot-browse').click();
  await expect(page.locator('#planner-page')).toBeVisible();

  // Only the Theory & Languages list, undergraduate, minus CS 4120, which is
  // already in the schedule.
  await expect
    .poll(() => listedCodes(page))
    .toEqual(expect.arrayContaining(['CS-3133', 'CS-4533', 'CS-4536']));
  const listed = await listedCodes(page);
  expect(listed).not.toContain('CS-4120');
  expect(listed.every(c => c.startsWith('CS-'))).toBe(true);
  await expect(page.locator('.degree-filter-banner')).toContainText(
    'THEORY & LANGUAGES',
  );

  // Ending the browse gives the planner back.
  await page.locator('.degree-filter-banner-clear').click();
  await expect(page.locator('.degree-filter-banner')).toHaveCount(0);
  expect(await criteria(page)).toBeUndefined();
});

test('a project slot has nothing to browse', async ({ page }) => {
  await setup(page, []);
  const mqp = slot(page, '31');
  await mqp.scrollIntoViewIfNeeded();
  await expect(mqp).toContainText('MQP');
  await expect(mqp.locator('.sheet-slot-browse')).toHaveCount(0);
});

test("switching schedules while browsing refreshes the filter's exclusions", async ({
  page,
}) => {
  await setup(page, ['CS 3733']);
  const idB = await page.evaluate(async () => {
    const s = (window as any).services;
    const sms = s.scheduleManagementService;
    const a = sms.getActiveScheduleId();
    const created = await sms.createNewSchedule('B');
    const cs = s.courseDataService
      .getAllDepartments()
      .find((d: any) => d.abbreviation === 'CS').courses;
    await s.courseSelectionService.selectCourse(
      cs.find((c: any) => c.number === '2102'),
    );
    await sms.setActiveSchedule(a);
    return created.schedule.id as string;
  });

  const cs2000 = slot(page, '18');
  await cs2000.scrollIntoViewIfNeeded();
  await cs2000.locator('.sheet-slot-browse').click();
  await expect(page.locator('#planner-page')).toBeVisible();

  const excluded = async () => (await criteria(page))?.excludedCourses ?? [];
  await expect.poll(excluded).toContain('CS 3733');
  expect(await excluded()).not.toContain('CS 2102');

  await page.evaluate(
    id =>
      (window as any).services.scheduleManagementService.setActiveSchedule(id),
    idB,
  );
  await expect.poll(excluded).toContain('CS 2102');
  expect(await excluded()).not.toContain('CS 3733');
  await expect(page.locator('.degree-filter-banner')).toContainText(
    'CS 2000 or higher',
  );
});

test('a course code opened while browsing is listed', async ({ page }) => {
  page.on('dialog', d => d.dismiss());
  await setup(page, ['CS 3733']);
  await slot(page, '23').scrollIntoViewIfNeeded();
  await slot(page, '23').locator('.sheet-slot-browse').click();
  await expect(page.locator('#planner-page')).toBeVisible();

  // CS 3733 isn't a Theory & Languages course; opening it ends the browse
  // rather than showing an empty list.
  await page.click('#degree-tab');
  await page
    .locator('.degree-rail .course-tile', { hasText: 'CS 3733' })
    .locator('.course-tile-code')
    .click();
  await expect(page.locator('#planner-page')).toBeVisible();
  await expect(
    page.locator('#course-container [data-course-id^="CS-3733-"]').first(),
  ).toBeVisible();
  await expect(page.locator('.degree-filter-banner')).toHaveCount(0);
});
