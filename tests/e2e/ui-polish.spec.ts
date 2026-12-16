import { test, expect, type App, type Page } from './fixtures';
import { DayOfWeek } from '../../src/types/types';
import { contrast } from './contrast';

/**
 * Small interaction and styling fixes across the schedule page: the wizard
 * sharing Escape with modals, the Add Event day pills and Section Info's day
 * order.
 */

const WEEKDAYS = [
  DayOfWeek.MONDAY,
  DayOfWeek.TUESDAY,
  DayOfWeek.WEDNESDAY,
  DayOfWeek.THURSDAY,
  DayOfWeek.FRIDAY,
];

// Longer than the modal's MODAL_IN/MODAL_OUT transitions plus slack.
const SETTLE_MS = 400;

test('bookmark filter remains visible under the pointer after toggling', async ({
  app,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await app.open();
  const button = page.locator('#bookmark-filter-btn');
  await button.hover();
  for (const [step, pressed] of [false, true, false].entries()) {
    if (step > 0) await button.click();
    await expect(button).toHaveAttribute('aria-pressed', String(pressed));
    const [ink, background] = await button.evaluate((el, active) => {
      const icon = getComputedStyle(el.querySelector('svg')!);
      return [
        active ? icon.fill : icon.stroke,
        getComputedStyle(el).backgroundColor,
      ];
    }, pressed);
    expect(contrast(ink, background)).toBeGreaterThanOrEqual(3);
  }
});

/**
 * Select a CS course whose first lecture meets on several days including
 * Monday and Friday, with that section chosen, and open the schedule page.
 * Returns the course id its blocks are drawn under.
 */
async function setupSchedule(app: App, page: Page): Promise<string> {
  await app.open();
  const id = await page.evaluate(
    async ([monday, friday]) => {
      const services = window.services;
      const courses = services.courseDataService
        .getAllDepartments()
        .flatMap(d => d.courses);
      const course = courses.find(c => {
        const days = c.lectures?.[0]?.section?.periods?.[0]?.days;
        return days && days.has(monday) && days.has(friday) && days.size >= 3;
      });
      const lecture = course?.lectures?.[0];
      if (!course || !lecture) throw new Error('No lecture meets Mon-Fri');
      await services.courseSelectionService.selectCourse(course);
      await services.courseSelectionService.setSelectedSection(
        course,
        lecture.section.number,
      );
      return course.id;
    },
    [DayOfWeek.MONDAY, DayOfWeek.FRIDAY],
  );
  await page.click('#schedule-tab');
  await expect(page.locator('.section-block').first()).toBeVisible();
  return id;
}

const wizard = (page: Page) =>
  page.locator('#schedule-sidebar-content.wizard-active');

async function openWizard(page: Page): Promise<void> {
  await page.locator('.schedule-course-header').first().click();
  await expect(wizard(page)).toHaveCount(1);
  await page.waitForTimeout(SETTLE_MS);
}

/** Select a course whose lecture step lists sections in more than one term. */
async function openPickerOnLongCourse(app: App, page: Page): Promise<void> {
  await app.open();
  await page.evaluate(async () => {
    const services = window.services;
    const course = services.courseDataService
      .getAllDepartments()
      .flatMap(d => d.courses)
      .find(c => {
        const terms = new Set(
          (c.lectures ?? []).map(l => l.section.computedTerm),
        );
        return (c.lectures?.length ?? 0) >= 4 && terms.size >= 2;
      });
    if (!course) throw new Error('No course has four lectures in two terms');
    await services.courseSelectionService.selectCourse(course);
  });
  await page.click('#schedule-tab');
  await openWizard(page);
}

test('escape over the wizard closes only the filter modal', async ({
  app,
  page,
}) => {
  await openPickerOnLongCourse(app, page);

  // Filtering sections is only on offer inside the picker.
  await page.click('#wizard-filter-btn');
  const modal = page.locator('[data-modal-type="filter-modal"]');
  await expect(modal).toBeVisible();
  await page.waitForTimeout(SETTLE_MS);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(SETTLE_MS);

  await expect(modal).toHaveCount(0);
  await expect(wizard(page)).toHaveCount(1);

  // With nothing over it, Escape is the wizard's again.
  await page.keyboard.press('Escape');
  await expect(wizard(page)).toHaveCount(0);
  await expect(page.locator('#wizard-filter-btn')).toHaveCount(0);
});

test('escape over the wizard closes only section info', async ({
  app,
  page,
}) => {
  await setupSchedule(app, page);
  await openWizard(page);

  await page.locator('.section-block').first().click();
  const modal = page.locator('.section-info-modal');
  await expect(modal).toBeVisible();
  await page.waitForTimeout(SETTLE_MS);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(SETTLE_MS);

  await expect(modal).toHaveCount(0);
  await expect(wizard(page)).toHaveCount(1);
});

test('the wizard and section info show the same compact seat meter', async ({
  app,
  page,
}) => {
  const id = await setupSchedule(app, page);
  const crn = await page.evaluate(courseId => {
    const course = window.services.courseDataService
      .getAllDepartments()
      .flatMap(d => d.courses)
      .find(c => c.id === courseId);
    const section = course?.lectures?.[0]?.section;
    if (!section) throw new Error(`${courseId} has no lecture`);
    Object.assign(section, { seats: 25, seatsAvailable: 9 });
    return section.crn;
  }, id);
  await openWizard(page);
  const card = wizard(page).locator(`[data-crn="${crn}"]`);
  const modal = page.locator('.section-info-modal');
  for (const view of [card, modal]) {
    if (view === modal) await page.locator('.section-block').first().click();
    const meter = view.getByRole('meter', { name: 'Seats taken' });
    await expect(meter).toHaveJSProperty('value', 16);
    await expect(meter).toHaveJSProperty('max', 25);
    await expect(view).toContainText('9 seats open');
    await expect(view).toContainText('16 / 25 enrolled');
  }
});

test('section info lists meeting days in week order', async ({ app, page }) => {
  const id = await setupSchedule(app, page);
  const expected = await page.evaluate(
    ([courseId, week]) => {
      const services = window.services;
      const course = services.courseDataService
        .getAllDepartments()
        .flatMap(d => d.courses)
        .find(c => c.id === courseId);
      const days = course?.lectures?.[0]?.section.periods[0]?.days;
      if (!days) throw new Error(`${courseId} has no meeting days`);
      return week.filter(d => days.has(d));
    },
    [id, WEEKDAYS] as const,
  );

  await page.locator(`.section-block[data-course-id="${id}"]`).first().click();
  const week = page.locator('.section-period').first().getByRole('img');
  await expect(week.locator('[data-meets="true"]')).toHaveText(expected);
  await expect(week).toHaveAccessibleName(/^Monday, .*Friday$/);
});

test('add event day pills show which days are selected', async ({
  app,
  page,
}) => {
  await setupSchedule(app, page);
  await page.click('#calendar-events-btn');
  await page
    .locator('[data-modal-type="calendar-events"]')
    .getByRole('button', { name: 'Add event' })
    .click();
  const modal = page.locator('[data-modal-type="local-event"]');
  await expect(modal).toBeVisible();
  await page.waitForTimeout(SETTLE_MS);

  const bg = (l: ReturnType<Page['locator']>) =>
    l.evaluate(el => getComputedStyle(el).backgroundColor);

  // The event type toggle has the same selected styling, and the same bug.
  const recurring = modal.getByRole('button', { name: 'Recurring' });
  const oneTime = modal.getByRole('button', { name: 'One-time' });
  expect(await bg(recurring)).not.toBe(await bg(oneTime));
  await expect(recurring).toHaveAttribute('aria-pressed', 'true');
  await expect(oneTime).toHaveAttribute('aria-pressed', 'false');

  // Monday is selected by default.
  const mon = modal.locator('button[title="Monday"]');
  const tue = modal.locator('button[title="Tuesday"]');
  expect(await bg(mon)).not.toBe(await bg(tue));
  await expect(mon).toHaveAttribute('aria-pressed', 'true');
  await expect(tue).toHaveAttribute('aria-pressed', 'false');

  await tue.click();
  await expect(tue).toHaveAttribute('aria-pressed', 'true');
  // Polled: the pill eases between its colours.
  await expect.poll(() => bg(tue)).toBe(await bg(mon));

  // Thursday reads "R", as on the course list, so the two pills are distinct.
  await expect(modal.locator('button[title="Thursday"]')).toHaveText('R');
  await expect(tue).toHaveText('T');

  // The last day can be deselected; saving then asks for one.
  await mon.click();
  await tue.click();
  await modal.locator('#event-title').fill('No days');
  await modal.getByRole('button', { name: 'Add Event' }).click();
  await expect(modal.getByText('Pick at least one day.')).toBeVisible();
});

test.describe('filtering in the section picker', () => {
  const FILTER_BTN = '#wizard-filter-btn';
  const filterWindow = (page: Page) =>
    page.locator('[data-modal-type="filter-modal"]');
  const cards = (page: Page) => page.locator('[data-crn]');

  test('narrows the list live and says by how much', async ({ app, page }) => {
    await openPickerOnLongCourse(app, page);
    const total = await cards(page).count();

    await page.click(FILTER_BTN);
    const panel = filterWindow(page);
    await expect(panel.locator('.modal-title')).toContainText(
      'Filter Sections',
    );
    await expect(panel.locator('.filter-preview')).toHaveText(
      `${total} of ${total} sections shown`,
    );
    // Only filters that can change the list are offered.
    await expect(panel).toContainText('Terms');
    await expect(panel).not.toContainText('Course Level');
    await expect(panel).not.toContainText('Credit');
    await expect(panel).not.toContainText('Department');

    const term = await page.evaluate(() => {
      const { course } =
        window.services.courseSelectionService.getSelectedCourses()[0];
      const section = course.lectures?.[0]?.section;
      if (!section) throw new Error('The picked course has no lecture');
      return section.computedTerm;
    });
    await panel.locator(`label[data-term-option="${term}"]`).click();

    await expect.poll(() => cards(page).count()).toBeLessThan(total);
    const shown = await cards(page).count();
    await expect(panel.locator('.filter-preview')).toHaveText(
      `${shown} of ${total} sections shown`,
    );

    await page.click('#modal-primary-btn');
    await expect(panel).toHaveCount(0);
    await expect(wizard(page)).toHaveCount(1);
    await expect(page.locator(FILTER_BTN)).toHaveClass(/btn-primary/);
  });

  test('neither hides a chosen course’s sections nor touches the course list’s filters', async ({
    app,
    page,
  }) => {
    await openPickerOnLongCourse(app, page);
    const total = await cards(page).count();

    const active = () =>
      page.evaluate(() =>
        window.services.filterService.getActiveFilters().map(x => x.id),
      );

    // A course filter never hides a chosen course's sections.
    await page.evaluate(() =>
      window.services.filterService.addFilter('graduateLevel', {
        level: 'graduate',
      }),
    );
    await page.waitForTimeout(SETTLE_MS);
    await expect(cards(page)).toHaveCount(total);
    await expect(page.locator(FILTER_BTN)).not.toHaveClass(/active/);

    // Clearing the picker's filters leaves the Classes page's alone.
    await page.evaluate(() =>
      window.services.filterService.addFilter('term', {
        terms: ['A'],
      }),
    );
    expect(await active()).toContain('graduateLevel');
    await page.click(FILTER_BTN);
    await filterWindow(page).getByRole('button', { name: 'Clear All' }).click();
    await page.click('#modal-primary-btn');

    await expect.poll(() => cards(page).count()).toBe(total);
    const after = await active();
    expect(after).toContain('graduateLevel');
    expect(after).not.toContain('term');
  });
});
