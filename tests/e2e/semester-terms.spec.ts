import { test, expect, type Page } from './fixtures';

/** Semester (F/S) sections in the course list and the saved selection. */

test.beforeEach(async ({ page }) => {
  // Skip the first-visit welcome tutorial so it doesn't overlay the flow.
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
});

async function load(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(
    () =>
      (window as any).services?.courseDataService?.getAllDepartments()?.length >
      0,
    undefined,
    { timeout: 30000 },
  );
}

/** A course whose every section is a fall-semester (F) section. */
async function fallOnlyCourse(page: Page) {
  return page.evaluate(() => {
    const svc: any = (window as any).services;
    const sectionsOf = (c: any) =>
      (c.lectures ?? []).flatMap((lg: any) => [
        lg.section,
        ...(lg.compatibleDiscussions ?? []),
        ...(lg.compatibleLabs ?? []),
      ]);
    const course = svc.courseDataService
      .getAllDepartments()
      .flatMap((d: any) => d.courses)
      .find((c: any) => {
        const secs = sectionsOf(c);
        return (
          secs.length > 0 && secs.every((s: any) => s.computedTerm === 'F')
        );
      });
    return {
      id: course.id as string,
      code: `${course.departmentAbbr}${course.number}`,
    };
  });
}

test('a fall-only course shows an F badge that opens its sections', async ({
  page,
}) => {
  // Exercise the stacked layout, where term badges sit below the title.
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  const { id, code } = await fallOnlyCourse(page);
  await page.fill('#search-input', code);

  // The list and grid views both render the course; use the one on screen.
  const badge = page
    .locator(`[data-course-id="${id}"] [data-term-badge][data-term="F"]`)
    .filter({ visible: true });
  await expect(badge).toBeVisible();
  await badge.click();
  await expect(
    page
      .locator(
        `[data-course-id="${id}"] [data-term-sections][data-term="F"] [data-section-badge]`,
      )
      .filter({ visible: true }),
  ).not.toHaveCount(0);
});

test('switching to a schedule with a semester section logs no term error', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await load(page);
  const { id } = await fallOnlyCourse(page);
  await page.evaluate(async courseId => {
    const svc: any = (window as any).services;
    const departments = svc.courseDataService.getAllDepartments();
    const course = departments
      .flatMap((d: any) => d.courses)
      .find((c: any) => c.id === courseId);
    await svc.courseSelectionService.selectCourse(course);
    svc.profileStateManager.setSelectedSection(
      course,
      course.lectures[0].section.number,
    );
    // Activating a schedule re-resolves its sections against the catalog,
    // which is where a semester term used to be reported as invalid.
    svc.profileStateManager.setCourseData(departments);
    const sms = svc.scheduleManagementService;
    await sms.setActiveSchedule(sms.getActiveScheduleId());
  }, id);

  expect(errors.filter(e => e.includes('computedTerm'))).toEqual([]);
});

test('the catalog chart follows filters and survives opening course details', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await load(page);
  const { code, id } = await fallOnlyCourse(page);
  await page.fill('#search-input', code);
  const row = page.locator(`[data-course-item][data-course-id="${id}"]`);
  await expect(row).toBeVisible();
  const overview = page.locator('#course-description');
  const fall = overview.getByText(/^Fall semester/);
  // One course can have several fall sections. Count the matching rows once.
  const results = page.locator('[data-course-item]');
  await expect(results).toHaveCount(1);
  await expect(fall).toHaveText(/Fall semester\s*1$/);
  await row.locator('[data-open-btn]').click();
  await expect(
    overview.getByRole('heading', { name: 'Courses by term' }),
  ).toHaveCount(0);
  await overview.getByRole('button', { name: /Catalog overview/ }).click();
  await expect(fall).toHaveText(/Fall semester\s*1$/);
});

test('expanded sections stay readable after a course leaves and re-enters the list', async ({
  page,
}) => {
  await load(page);
  const { id, code } = await fallOnlyCourse(page);
  await page.fill('#search-input', code);
  const course = page.locator(`[data-course-item][data-course-id="${id}"]`);
  await course.locator('button[data-term="F"]').click();
  const section = course.locator('[data-section-badge]').first();
  await expect(section).toHaveCSS('opacity', '1');
  await page.fill('#search-input', 'zzzzzzzzzzzz');
  await expect(course).toHaveCount(0);
  await page.fill('#search-input', code);
  await expect(section).toHaveCSS('opacity', '1');
});

test('term buttons stay in place and keep focus when switching sections', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await load(page);
  const row = page
    .locator('[data-course-item]')
    .filter({ has: page.locator('button[data-term-badge]').nth(1) })
    .first();
  await row.scrollIntoViewIfNeeded();
  const terms = row.locator('button[data-term-badge]');
  const first = terms.first();
  const second = terms.nth(1);
  const before = await first.boundingBox();
  await first.press('Enter');
  await expect(first).toHaveAttribute('aria-expanded', 'true');
  await expect(first).toBeFocused();
  await expect(row.locator('[data-section-badge]').first()).toHaveCSS(
    'opacity',
    '1',
  );
  expect(await first.boundingBox()).toEqual(before);
  await second.press('Space');
  await expect(second).toBeFocused();
  await expect(first).toHaveAttribute('aria-expanded', 'false');
  await expect(row.locator('[data-term-sections]')).toHaveAttribute(
    'data-term',
    (await second.getAttribute('data-term'))!,
  );
  await second.press('Space');
  await expect(row.locator('[data-term-sections]')).toHaveCount(0);
  await expect(second).toBeFocused();
});
