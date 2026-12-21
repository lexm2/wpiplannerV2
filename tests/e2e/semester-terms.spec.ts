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
  const section = page
    .locator(
      `[data-course-id="${id}"] [data-term-sections][data-term="F"] [data-section-badge]`,
    )
    .filter({ visible: true })
    .first();
  const crn = await section.getAttribute('data-crn');
  await section.getByRole('button').click();
  const card = page.locator('#course-description [aria-current="true"]');
  await expect(card).toContainText(`CRN: ${crn}`);
  await expect(card).toBeInViewport();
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

  // A professor's link is underlined on any badge, and takes the colour of the
  // text around it, so that a full (primary) badge never shows primary on
  // primary.
  const links = row.locator('a.professor-link');
  await expect(links.first()).toBeVisible();
  const mismatches = () =>
    links.evaluateAll(els =>
      els.slice(0, 5).flatMap(el => {
        const own = getComputedStyle(el);
        const problems: string[] = [];
        if (!own.textDecorationLine.includes('underline'))
          problems.push(`${el.textContent} is not underlined`);
        const around = el.parentElement;
        if (around && own.color !== getComputedStyle(around).color)
          problems.push(`${el.textContent} is not in the surrounding colour`);
        return problems;
      }),
    );
  // Polled: the link's colour eases to its badge's.
  await expect.poll(mismatches).toEqual([]);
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

test('a section badge reveals its card even after switching component tabs', async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await app.open();
  const { id, code, term, crn } = await page.evaluate(() => {
    for (const dept of window.services.courseDataService.getAllDepartments()) {
      for (const course of dept.courses) {
        for (const lecture of course.lectures ?? []) {
          const lab = lecture.compatibleLabs.at(-1);
          if (lab && !lecture.section.isInterestList) {
            return {
              id: course.id,
              code: course.departmentAbbr + course.number,
              term: lab.computedTerm,
              crn: lab.crn,
            };
          }
        }
      }
    }
    throw new Error('No lecture with a lab');
  });
  await page.fill('#search-input', code);
  const row = page.locator(`[data-course-item][data-course-id="${id}"]`);
  await row.locator(`button[data-term="${term}"]`).click();
  const badge = row.locator(`[data-section-badge][data-crn="${crn}"]`).first();
  const number = badge.getByRole('button');
  const details = page.locator('#course-description');
  const card = details.locator('[data-panel="labs"] [aria-current="true"]');
  // Hit the padding beside the number, outside the button's text.
  await badge.click({ position: { x: 3, y: 10 } });
  await expect(card).toContainText(`CRN: ${crn}`);
  await expect(card).toBeInViewport();
  await expect(number).toBeFocused();
  await details.locator('[data-tab="lectures"]').click();
  await number.press('Enter');
  await expect(card).toBeInViewport();
  await row.locator('[data-open-btn]').click();
  await expect(details.locator('[aria-current="true"]')).toHaveCount(0);
});
