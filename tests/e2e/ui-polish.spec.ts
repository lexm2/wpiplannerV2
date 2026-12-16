import { test, expect, type Page } from './fixtures';
import { contrast } from './contrast';

/**
 * Small interaction and styling fixes across the schedule page: the wizard
 * sharing Escape with modals, the Add Event day pills, the theme dropdown,
 * Section Info's day order and the wizard footer.
 */

// Longer than the modal's MODAL_IN/MODAL_OUT transitions plus slack.
const SETTLE_MS = 400;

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

test('bookmark filter remains visible under the pointer after toggling', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await load(page);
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
async function setupSchedule(page: Page): Promise<string> {
  await load(page);
  const id = await page.evaluate(async () => {
    const services = (window as any).services;
    const courses = services.courseDataService
      .getAllDepartments()
      .flatMap((d: any) => d.courses);
    const course = courses.find((c: any) => {
      const days = c.lectures?.[0]?.section?.periods?.[0]?.days;
      return days && days.has('M') && days.has('F') && days.size >= 3;
    });
    await services.courseSelectionService.selectCourse(course);
    await services.courseSelectionService.setSelectedSection(
      course,
      course.lectures[0].section.number,
    );
    return course.id as string;
  });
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
async function openPickerOnLongCourse(page: Page): Promise<void> {
  await load(page);
  await page.evaluate(async () => {
    const services = (window as any).services;
    const course = services.courseDataService
      .getAllDepartments()
      .flatMap((d: any) => d.courses)
      .find((c: any) => {
        const terms = new Set(
          (c.lectures ?? []).map((l: any) => l.section.computedTerm),
        );
        return c.lectures?.length >= 4 && terms.size >= 2;
      });
    await services.courseSelectionService.selectCourse(course);
  });
  await page.click('#schedule-tab');
  await openWizard(page);
}

test('escape over the wizard closes only the filter modal', async ({
  page,
}) => {
  await openPickerOnLongCourse(page);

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
});

test('escape over the wizard closes only section info', async ({ page }) => {
  await setupSchedule(page);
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
  page,
}) => {
  const id = await setupSchedule(page);
  const crn = await page.evaluate(courseId => {
    const course = (window as any).services.courseDataService
      .getAllDepartments()
      .flatMap((d: any) => d.courses)
      .find((c: any) => c.id === courseId);
    const section = course.lectures[0].section;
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

test('section info lists meeting days in week order', async ({ page }) => {
  const id = await setupSchedule(page);
  const expected = await page.evaluate(courseId => {
    const services = (window as any).services;
    const course = services.courseDataService
      .getAllDepartments()
      .flatMap((d: any) => d.courses)
      .find((c: any) => c.id === courseId);
    const days: Set<string> = course.lectures[0].section.periods[0].days;
    return ['M', 'T', 'W', 'R', 'F'].filter(d => days.has(d));
  }, id);

  await page.locator(`.section-block[data-course-id="${id}"]`).first().click();
  const week = page.locator('.section-period').first().getByRole('img');
  await expect(week.locator('[data-meets="true"]')).toHaveText(expected);
  await expect(week).toHaveAccessibleName(/^Monday, .*Friday$/);
});

test('the wizard footer is opaque over the section cards', async ({ page }) => {
  // Below the 1100px-tall breakpoint the footer overlays the scrolling cards.
  await page.setViewportSize({ width: 1280, height: 720 });
  await setupSchedule(page);
  await openWizard(page);

  const bg = await page
    .locator('[class*="wizard-footer"]')
    .evaluate(el => getComputedStyle(el).backgroundColor);
  expect(bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(bg).not.toBe('transparent');
});

test('add event day pills show which days are selected', async ({ page }) => {
  await setupSchedule(page);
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

test('escape closes the theme dropdown', async ({ page }) => {
  await load(page);
  await page.click('#theme-dropdown');
  await expect(page.locator('#theme-options')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.locator('#theme-options')).toHaveCount(0);
  await expect(page.locator('#theme-dropdown')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(page.locator('#theme-dropdown')).toBeFocused();
});

test.describe('filtering in the section picker', () => {
  const FILTER_BTN = '#wizard-filter-btn';
  const filterWindow = (page: Page) =>
    page.locator('[data-modal-type="filter-modal"]');
  const cards = (page: Page) => page.locator('[data-crn]');

  test('is only on offer inside the picker', async ({ page }) => {
    await openPickerOnLongCourse(page);
    await expect(page.locator(FILTER_BTN)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(wizard(page)).toHaveCount(0);
    await expect(page.locator(FILTER_BTN)).toHaveCount(0);
    await expect(page.locator(FILTER_BTN)).toHaveCount(0);
  });

  test('narrows the list live and says by how much', async ({ page }) => {
    await openPickerOnLongCourse(page);
    const total = await cards(page).count();

    await page.click(FILTER_BTN);
    const panel = filterWindow(page);
    await expect(panel.locator('.modal-title')).toContainText(
      'Filter Sections',
    );
    await expect(panel.locator('.filter-preview')).toHaveText(
      `${total} of ${total} sections shown`,
    );

    const term = await page.evaluate(() => {
      const { course } = (
        window as any
      ).services.courseSelectionService.getSelectedCourses()[0];
      return course.lectures[0].section.computedTerm as string;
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

  test('offers only filters that can change the list', async ({ page }) => {
    await openPickerOnLongCourse(page);
    await page.click(FILTER_BTN);
    const panel = filterWindow(page);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Terms');
    await expect(panel).not.toContainText('Course Level');
    await expect(panel).not.toContainText('Credit');
    await expect(panel).not.toContainText('Department');
  });

  test('leaves the course list’s filters alone', async ({ page }) => {
    await openPickerOnLongCourse(page);
    const total = await cards(page).count();

    // Set on the Classes page, and nothing to do with this course's sections.
    await page.evaluate(() => {
      const f = (window as any).services.filterService;
      f.addFilter('graduateLevel', { level: 'graduate' });
      f.addFilter('term', { terms: ['A'] });
    });
    const active = () =>
      page.evaluate(() =>
        (window as any).services.filterService
          .getActiveFilters()
          .map((x: any) => x.id as string),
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

  test('a course filter never hides a chosen course’s sections', async ({
    page,
  }) => {
    await openPickerOnLongCourse(page);
    const total = await cards(page).count();

    await page.evaluate(() =>
      (window as any).services.filterService.addFilter('graduateLevel', {
        level: 'graduate',
      }),
    );
    await page.waitForTimeout(SETTLE_MS);

    await expect(cards(page)).toHaveCount(total);
    await expect(page.locator(FILTER_BTN)).not.toHaveClass(/active/);
  });
});
