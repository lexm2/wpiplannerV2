import { test, expect, type Page } from './fixtures';
import type { Course } from '../../src/types/types';
import { AcademicTerm } from '../../src/types/schedule';

/** Semester (F/S) sections in the course list and the saved selection. */

/** A course whose every section is a fall-semester (F) section. */
async function fallOnlyCourse(page: Page) {
  return page.evaluate(fall => {
    const svc = window.services;
    const sectionsOf = (c: Course) =>
      (c.lectures ?? []).flatMap(lg => [
        lg.section,
        ...(lg.compatibleDiscussions ?? []),
        ...(lg.compatibleLabs ?? []),
      ]);
    const course = svc.courseDataService
      .getAllDepartments()
      .flatMap(d => d.courses)
      .find(c => {
        const secs = sectionsOf(c);
        return secs.length > 0 && secs.every(s => s.computedTerm === fall);
      });
    if (!course) throw new Error('No course is offered only in the fall');
    return {
      id: course.id,
      code: `${course.departmentAbbr}${course.number}`,
    };
  }, AcademicTerm.F);
}

test('a fall-only course shows an F badge that opens its sections', async ({
  app,
  page,
}) => {
  // Exercise the stacked layout, where term badges sit below the title.
  await page.setViewportSize({ width: 390, height: 844 });
  await app.open();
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
  app,
  page,
}) => {
  await app.open();
  const { id } = await fallOnlyCourse(page);
  await page.evaluate(async courseId => {
    const svc = window.services;
    const departments = svc.courseDataService.getAllDepartments();
    const course = departments
      .flatMap(d => d.courses)
      .find(c => c.id === courseId);
    const lecture = course?.lectures?.[0];
    if (!course || !lecture) throw new Error(`${courseId} has no lecture`);
    await svc.courseSelectionService.selectCourse(course);
    svc.profileStateManager.setSelectedSection(course, lecture.section.number);
    // Activating a schedule re-resolves its sections against the catalog,
    // which is where a semester term used to be reported as invalid.
    svc.profileStateManager.setCourseData(departments);
    const sms = svc.scheduleManagementService;
    const active = sms.getActiveScheduleId();
    if (!active) throw new Error('There is no active schedule');
    await sms.setActiveSchedule(active);
  }, id);
  // The page fixture fails the test on any console error, which is how a
  // semester term reported as invalid shows.
});

test('the catalog chart follows filters and survives opening course details', async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open();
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
  app,
  page,
}) => {
  await app.open();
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
  app,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open();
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

test('professor links carry an underline affordance on every background', async ({
  app,
  page,
}) => {
  await app.open();
  // Section badges (and their professor links) only render once a department
  // is selected and a course expanded.
  await page.locator('.department-item').first().click();
  await page.locator('[data-course-item]').first().click();
  await expect(page.locator('a.professor-link').first()).toBeVisible();

  const info = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('a.professor-link'));
    return links.slice(0, 5).map(el => {
      const cs = getComputedStyle(el);
      const badge = el.closest('[data-section-badge]');
      return {
        decoration: cs.textDecorationLine,
        color: cs.color,
        inBadge: !!badge,
        badgeColor: badge ? getComputedStyle(badge).color : null,
      };
    });
  });
  expect(info.length).toBeGreaterThan(0);
  for (const l of info) {
    expect(l.decoration).toContain('underline');
    // color: inherit => identical to the badge's own colour, so a full
    // badge (primary background) can never render primary-on-primary.
    if (l.inBadge) expect(l.color).toBe(l.badgeColor);
  }
});
