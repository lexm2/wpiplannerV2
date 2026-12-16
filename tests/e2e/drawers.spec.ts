import { test, expect, type App, type Locator, type Page } from './fixtures';
import { IPHONE_UA } from './devices';

/**
 * Side panels as drawers. Each page hides its side panels below a breakpoint
 * (the Classes sidebar and right panel at 1200px, the schedule sidebar at
 * 1024px); a header or toolbar button then slides the panel in over the page.
 * Above the breakpoints nothing changes.
 */

// A drawer only fails to take focus while it slides in, so these specs need the
// real motion.
test.use({ motion: 'full' });

/** Select a couple of courses so the schedule sidebar has something to act on. */
async function selectCourses(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const s = window.services;
    const cs = s.courseDataService
      .getAllDepartments()
      .find(d => d.abbreviation === 'CS');
    for (const course of cs?.courses.slice(0, 2) ?? [])
      await s.courseSelectionService.selectCourse(course);
  });
}

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

const departments = (page: Page) => page.locator('.sidebar');
const details = (page: Page) => page.locator('[data-right-panel]');
const scheduleSidebar = (page: Page) => page.locator('.schedule-sidebar');

/** Is the panel shown on screen, as opposed to parked off-canvas? */
async function expectShown(panel: Locator): Promise<void> {
  await expect(panel).toBeVisible();
  await expect(panel).toBeInViewport({ ratio: 0.9 });
}

const focusIsWithin = (panel: Locator) =>
  panel.evaluate(el => el.contains(document.activeElement));

test.describe('at 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('no drawer buttons, panels stay inline, and a course opens no drawer', async ({
    app,
    page,
  }) => {
    await app.open();
    await expect(button(page, 'Departments')).toBeHidden();
    await expect(button(page, 'Details')).toBeHidden();
    await expectShown(departments(page));
    await expectShown(details(page));
    await expect(page.locator('.side-panel-backdrop')).toHaveCount(0);

    await page.click('#schedule-tab');
    await expect(button(page, 'Courses')).toBeHidden();
    await expectShown(scheduleSidebar(page));
    // Still resizable inline.
    await expect(
      page.getByRole('separator', { name: 'Resize schedule sidebar' }),
    ).toBeVisible();

    // Clicking a course opens no drawer.
    await page.click('#planner-tab');
    await page.locator('[data-course-item]').first().click();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
    await expect(page.locator('.side-panel-backdrop')).toHaveCount(0);
  });
});

test.describe('at 1100x800', () => {
  test.use({ viewport: { width: 1100, height: 800 } });

  test('clicking a course, or Details, shows its description in a drawer', async ({
    app,
    page,
  }) => {
    await app.open();
    await expect(details(page)).toBeHidden();
    const item = page.locator('[data-course-item]').first();
    const id = await item.getAttribute('data-course-id');
    await item.click();

    await expectShown(details(page));
    const name = await page.evaluate(courseId => {
      const course = window.services.courseDataService
        .getAllDepartments()
        .flatMap(d => d.courses)
        .find(c => c.id === courseId);
      if (!course) throw new Error(`No course ${courseId}`);
      return course.name;
    }, id);
    await expect(page.locator('#course-description')).toContainText(name);
    expect(await focusIsWithin(details(page))).toBe(true);

    await page.keyboard.press('Escape');
    await expect(details(page)).toBeHidden();

    // The Details button opens it too, and its close button hands focus back.
    await button(page, 'Details').click();
    await expectShown(details(page));
    await details(page).getByRole('button', { name: 'Close Details' }).click();
    await expect(details(page)).toBeHidden();
    await expect(button(page, 'Details')).toBeFocused();
  });

  test('the Departments drawer filters the list, and a backdrop click closes it', async ({
    app,
    page,
  }) => {
    await app.open();
    await expect(departments(page)).toBeHidden();
    const opener = button(page, 'Departments');
    await opener.click();

    await expectShown(departments(page));
    expect(await focusIsWithin(departments(page))).toBe(true);
    await expect(page.locator('.side-panel-backdrop')).toBeVisible();

    await departments(page).locator('[data-dept-id="CS"]').click();
    await page.keyboard.press('Escape');
    await expect(departments(page)).toBeHidden();
    await expect(opener).toBeFocused();

    const codes = await page
      .locator('[data-course-item]')
      .evaluateAll(els =>
        els.slice(0, 10).map(el => el.getAttribute('data-course-id')),
      );
    expect(codes.length).toBeGreaterThan(0);
    const depts = await page.evaluate(
      ids =>
        ids.map(
          id =>
            window.services.courseDataService
              .getAllDepartments()
              .flatMap(d => d.courses)
              .find(c => c.id === id)?.departmentAbbr,
        ),
      codes,
    );
    expect(new Set(depts)).toEqual(new Set(['CS']));

    // A backdrop click closes it.
    await opener.click();
    await expectShown(departments(page));
    // Right of the left drawer, so on the backdrop rather than the panel.
    await page.mouse.click(1050, 400);
    await expect(departments(page)).toBeHidden();
    await expect(page.locator('.side-panel-backdrop')).toHaveCount(0);
  });

  test('a drawer closes when the window widens past its breakpoint', async ({
    app,
    page,
  }) => {
    await app.open();
    await button(page, 'Departments').click();
    await expectShown(departments(page));
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator('.side-panel-backdrop')).toHaveCount(0);
    await expectShown(departments(page));
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  });
});

const SCHEDULE_CASES = [
  { name: '1000x700 window', viewport: { width: 1000, height: 700 } },
  {
    name: 'phone',
    viewport: { width: 390, height: 844 },
    userAgent: IPHONE_UA,
    hasTouch: true,
  },
];

for (const { name, ...options } of SCHEDULE_CASES) {
  test.describe(`on a ${name}`, () => {
    test.use(options);

    async function openCourses(app: App, page: Page): Promise<Locator> {
      await app.open();
      await selectCourses(page);
      await page.click('#schedule-tab');
      await expect(scheduleSidebar(page)).toBeHidden();
      const opener = button(page, 'Courses');
      await opener.click();
      await expectShown(scheduleSidebar(page));
      return opener;
    }

    test('Courses opens the schedule sidebar with its controls', async ({
      app,
      page,
    }) => {
      const opener = await openCourses(app, page);
      const sidebar = scheduleSidebar(page);
      expect(await focusIsWithin(sidebar)).toBe(true);
      await expect(sidebar.locator('.schedule-course-item')).toHaveCount(2);
      // Clear all sections appears at the end of the list once a section is
      // chosen, not in the header.
      await expect(sidebar.locator('#clear-all-sections-btn')).toHaveCount(0);
      await page.evaluate(async () => {
        const s = window.services;
        const course = s.courseSelectionService
          .getSelectedCourses()
          .map(sc => sc.course)
          .find(c => c.lectures?.length);
        const lecture = course?.lectures?.[0];
        if (!course || !lecture)
          throw new Error('No selected course has a lecture');
        await s.courseSelectionService.setSelectedSection(
          course,
          lecture.section.number,
        );
      });
      const clearAll = sidebar.locator(
        '.schedule-sidebar-content #clear-all-sections-btn',
      );
      await expect(clearAll).toBeVisible();
      await expect(clearAll).toHaveText('Clear all sections');

      // A modal opened from the drawer: Escape closes the modal only.
      await sidebar.getByRole('button', { name: /Calendar Events/ }).click();
      const calendarEvents = page.locator(
        '[data-modal-type="calendar-events"]',
      );
      await expect(calendarEvents).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(calendarEvents).toHaveCount(0);
      await expectShown(sidebar);

      await sidebar
        .getByRole('button', { name: 'Auto-generate schedule' })
        .click();
      const intro = page.locator('[data-modal-type="auto-schedule-intro"]');
      await expect(intro).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(intro).toHaveCount(0);
      await expectShown(sidebar);

      // Then Escape closes the drawer, and focus goes back to its opener.
      await page.keyboard.press('Escape');
      await expect(sidebar).toBeHidden();
      await expect(opener).toBeFocused();

      // So does its close button.
      await opener.click();
      await expectShown(sidebar);
      await sidebar.getByRole('button', { name: 'Close Courses' }).click();
      await expect(sidebar).toBeHidden();
      await expect(opener).toBeFocused();
    });

    test('the section picker opens its filters over the drawer', async ({
      app,
      page,
    }) => {
      await openCourses(app, page);
      const sidebar = scheduleSidebar(page);
      await page.evaluate(async () => {
        const s = window.services;
        const course = s.courseDataService
          .getAllDepartments()
          .flatMap(d => d.courses)
          .find(c => (c.lectures?.length ?? 0) >= 4);
        if (!course) throw new Error('No course has four lectures');
        await s.courseSelectionService.selectCourse(course);
      });
      await sidebar.locator('.schedule-course-header').last().click();

      await sidebar.locator('#wizard-filter-btn').click();
      const filter = page.locator('[data-modal-type="filter-modal"]');
      await expect(filter).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(filter).toHaveCount(0);
      await expectShown(sidebar);
      await expect(sidebar.locator('#wizard-filter-btn')).toBeVisible();
    });
  });
}

/**
 * The one rule SidePanel exists to hold, checked on every panel the app renders:
 * a resizable panel is positioned, does not scroll itself, and carries exactly
 * one handle. A panel that scrolls drags its own handle out of view.
 */
test('every side panel keeps its handle out of the scrolling element', async ({
  app,
  page,
}) => {
  await app.open();
  await page.locator('.side-panel').first().waitFor();

  for (const pageId of ['planner', 'schedule']) {
    await page.click(`#${pageId}-tab`);
    const panels = await page.evaluate(pid => {
      const host = document.getElementById(`${pid}-page`)!;
      return [...host.querySelectorAll('.side-panel')].map(el => ({
        cls: el.className,
        overflowY: getComputedStyle(el).overflowY,
        position: getComputedStyle(el).position,
        handles: el.querySelectorAll('.resize-handle').length,
      }));
    }, pageId);

    expect(panels.length).toBeGreaterThan(0);
    for (const panel of panels) {
      expect(panel.position, panel.cls).toBe('relative');
      expect(panel.overflowY, panel.cls).toBe('hidden');
      expect(panel.handles, panel.cls).toBe(1);
    }
  }
});

for (const width of [390, 800]) {
  test(`drawer leaves navigation clear and usable at ${width}px`, async ({
    app,
    page,
  }) => {
    await page.setViewportSize({ width, height: 820 });
    await app.open();
    const opener = button(page, 'Departments');
    await opener.click();
    await expectShown(departments(page));
    await app.settled();
    const nav = (await page.locator('.app-header').boundingBox())!;
    for (const layer of [
      departments(page),
      page.locator('.side-panel-backdrop'),
    ]) {
      const box = (await layer.boundingBox())!;
      expect(box.y + box.height <= nav.y || box.y >= nav.y + nav.height).toBe(
        true,
      );
    }
    await opener.click();
    await expect(departments(page)).toBeHidden();
    await opener.click();
    await expectShown(departments(page));
    await page.click('#schedule-tab');
    await expect(page.locator('#schedule-tab')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.locator('.side-panel-backdrop')).toHaveCount(0);
  });
}
