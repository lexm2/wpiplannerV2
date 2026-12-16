import { test, expect, type Page } from './fixtures';
import { BOX, PDF_JS_NOISE, box, openSheet, tile } from './degreePage';

/** Planning ahead from the sheet: browsing the planner for one empty box. */

test.use({
  viewport: { width: 1280, height: 800 },
  expectedConsole: PDF_JS_NOISE,
});

const findCourses = (page: Page) =>
  page.locator('.sheet-status').getByRole('button', { name: 'Find courses' });
const banner = (page: Page) => page.locator('.degree-filter-banner');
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

test('Find courses lists what fits an empty box, and says so', async ({
  page,
}) => {
  await openSheet(page, ['CS 4120']);
  await box(page, BOX.theory).click();
  await findCourses(page).click();
  await expect(page.locator('#planner-page')).toBeVisible();

  // Only the Theory & Languages list, undergraduate, minus CS 4120, which is
  // already in the schedule.
  await expect
    .poll(() => listedCodes(page))
    .toEqual(expect.arrayContaining(['CS-3133', 'CS-4533', 'CS-4536']));
  const listed = await listedCodes(page);
  expect(listed).not.toContain('CS-4120');
  expect(listed.every(c => c.startsWith('CS-'))).toBe(true);
  await expect(banner(page)).toContainText('THEORY & LANGUAGES');

  // Ending the browse gives the planner back.
  await page.locator('.degree-filter-banner-clear').click();
  await expect(banner(page)).toHaveCount(0);
  expect(await criteria(page)).toBeUndefined();
});

test('a project box has nothing to find', async ({ page }) => {
  await openSheet(page);
  await box(page, BOX.mqp).click();
  await expect(page.locator('.sheet-status')).toContainText('MQP');
  await expect(findCourses(page)).toHaveCount(0);
});

test('switching schedules while browsing changes what is left out', async ({
  page,
}) => {
  await openSheet(page, ['CS 3733']);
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

  await box(page, BOX.cs2000b).click();
  await findCourses(page).click();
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
  await expect(banner(page)).toContainText('CS 2000 or higher');
});

test('Course details opens the course, ending a browse that would hide it', async ({
  page,
}) => {
  await openSheet(page, ['CS 3733']);
  await box(page, BOX.theory).click();
  await findCourses(page).click();
  await expect(page.locator('#planner-page')).toBeVisible();

  await page.click('#degree-tab');
  await tile(page, 'CS 3733').click();
  await page.getByRole('button', { name: 'Course details' }).click();
  await expect(page.locator('#planner-page')).toBeVisible();
  await expect(
    page.locator('#course-container [data-course-id^="CS-3733-"]').first(),
  ).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
});
