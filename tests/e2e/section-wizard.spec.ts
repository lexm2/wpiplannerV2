import { test, expect, type Page } from './fixtures';
import { DayOfWeek } from '../../src/types/types';

const WEEKDAYS = [
  DayOfWeek.MONDAY,
  DayOfWeek.TUESDAY,
  DayOfWeek.WEDNESDAY,
  DayOfWeek.THURSDAY,
  DayOfWeek.FRIDAY,
];

test.beforeEach(async ({ app }) => {
  await app.open();
});

test.describe('with real motion', () => {
  // The wizard takes focus as it opens, which a transition can lose.
  test.use({ motion: 'full' });

  test('wizard names its course, shows every meeting, and manages focus', async ({
    app,
    page,
  }) => {
    await app.select(['ML 4011']);
    await page.getByRole('button', { name: 'Schedule view' }).click();
    await expect(
      page.locator('#schedule-sidebar-content .incomplete-warning'),
    ).toContainText('Pick sections');

    const card = page.locator('.schedule-course-header', { hasText: 'ML4011' });
    await card.focus();
    await page.keyboard.press('Enter');
    const panel = page
      .getByRole('region')
      .filter({ has: page.locator('[data-crn]') });
    await expect(panel.getByRole('heading', { level: 2 })).toContainText(
      'Leadership And Management I',
    );
    await expect(panel.getByRole('heading', { level: 2 })).toBeFocused();
    await expect(page.locator('.schedule-course-list')).toHaveAttribute(
      'inert',
      '',
    );

    // A double-click on Next advances exactly one step.
    await page.locator('[data-crn]').first().click();
    await page.locator('#wizard-next-btn').dblclick();
    await expect(
      page.locator('[data-step="discussion"]:not(button)'),
    ).toHaveCount(1);
    const meeting = page
      .locator('[data-crn]', { hasText: 'AD01' })
      .getByRole('img', { name: 'Tuesday, Wednesday, Thursday', exact: true });
    await expect(meeting.locator('[data-meets="true"]')).toHaveText([
      'T',
      'W',
      'R',
    ]);
    await expect(meeting.locator('..')).toContainText('6:00 AM – 7:30 AM');

    await page.keyboard.press('Control+z');
    await expect(page.locator('#undo-btn')).toBeDisabled();

    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(card).toBeFocused();
  });
});

test('Escape closes the wizard before zooming a focused term back out', async ({
  app,
  page,
}) => {
  await app.select(['ML 4011']);
  await page.getByRole('button', { name: 'Schedule view' }).click();
  await page.getByRole('button', { name: 'Zoom to A term' }).click();
  const grid = page.locator('[data-focused-term="A"]');
  await expect(grid).toHaveCount(1);

  await page.locator('.schedule-course-header', { hasText: 'ML4011' }).click();
  await expect(page.locator('[data-crn]').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-crn]')).toHaveCount(0);
  await expect(grid).toHaveCount(1);

  // The zoom ignores keys until its own animation has finished.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(grid).toHaveCount(0, { timeout: 500 });
  }).toPass();
});

test('removing the course closes the wizard', async ({ app, page }) => {
  const [id] = await app.select(['PH 1120']);
  await page.getByRole('button', { name: 'Schedule view' }).click();
  await page.locator('.schedule-course-header').first().click();
  await expect(page.locator('[data-crn]').first()).toBeVisible();
  await page.evaluate(async id => {
    const svc = window.services;
    const selected = svc.courseSelectionService
      .getSelectedCourses()
      .find(s => s.course.id === id);
    if (!selected) throw new Error(`${id} is not selected`);
    await svc.courseSelectionService.unselectCourse(selected.course);
  }, id);
  await expect(page.locator('[data-crn]')).toHaveCount(0);
});

test('adding a course from another year offers a schedule of that year', async ({
  page,
}) => {
  await page.evaluate(() => {
    const svc = window.services;
    const c = svc.courseDataService
      .getAllDepartments()
      .flatMap(d => d.courses)
      .find(c => c.academicYear === 2027);
    if (!c) throw new Error('No 2027 course in the catalog');
    void svc.courseSelectionService.toggleCourseSelection(c);
  });
  await page.getByRole('button', { name: /Create 2027-28 schedule/ }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const a = window.services.profileStateManager.getActiveSchedule();
        return [a?.year, a?.selectedCourses.length];
      }),
    )
    .toEqual([2027, 1]);
});

test('Change Sections opens on the current picks and keeps them', async ({
  app,
  page,
}) => {
  await app.select(['PH 1120']);
  await page.getByRole('button', { name: 'Schedule view' }).click();
  const header = page.locator('.schedule-course-header').first();
  await header.click();
  const first = page.locator('[data-crn]').first();
  const crn = await first.getAttribute('data-crn');
  await first.click();
  await page.locator('#wizard-next-btn').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-crn]')).toHaveCount(0);

  const picked = () =>
    page.evaluate(
      () =>
        window.services.courseSelectionService.getSelectedCourses()[0].selected
          .lecture?.crn,
    );
  // Cancel keeps nothing; commit one lecture first.
  expect(await picked()).toBeUndefined();
  await header.click();
  await page.locator(`[data-crn="${crn}"]`).click();
  const footer = page.getByRole('button', { name: /^(Skip|Next|Finish)$/ });
  for (let i = 0; i < 4; i++) {
    const label = await footer.textContent();
    await footer.click();
    if (label?.trim() === 'Finish') break;
  }
  await page.getByRole('button', { name: 'Finish anyway' }).click();
  await expect.poll(picked).toBe(Number(crn));

  await header.click();
  await expect(page.locator(`[data-crn="${crn}"]`)).toHaveClass(/selected/);
});

test.describe('with room for the wizard footer', () => {
  // Tall enough that the sidebar's auto-schedule footer doesn't overlap the
  // wizard's own footer buttons.
  test.use({ viewport: { width: 1600, height: 1400 } });

  /**
   * The wizard's selection used to be deep `$state`, i.e. a Proxy. It is handed
   * to the state layer as-is and ends up inside a persisted Schedule, which
   * crosses `postMessage` into the storage worker - and a Proxy is not
   * structured-cloneable. Every save of that schedule threw DataCloneError,
   * `executeSave` swallowed it, and the selection showed on the calendar until
   * the next reload. CS 2022's discussion was the reproducer.
   */
  test(
    'a discussion picked in the wizard survives a reload',
    { tag: '@quick' },
    async ({ app, page }) => {
      // CS 2022 Discrete Mathematics: lecture AL01 (348532) + discussion AD01 (348534).
      const [courseId] = await app.select(['CS 2022']);
      expect(courseId).toBe('CS-2022-2026');
      await page.click('#schedule-tab');
      await page
        .locator('.schedule-course-header', { hasText: 'CS2022' })
        .click();

      // Before anything is picked, no crumb may claim completion.
      const discussionCrumb = page.locator('button[data-step="discussion"]');
      const lecture = page.locator('[data-crn="348532"]'); // lecture AL01
      await lecture.click();
      await expect(lecture).toHaveAttribute('aria-pressed', 'true');
      await expect(discussionCrumb).toHaveCount(1);
      expect(await discussionCrumb.getAttribute('class')).not.toMatch(
        /completed/,
      );
      await expect(discussionCrumb.locator('text=✓')).toHaveCount(0);

      await page.locator('#wizard-next-btn').click(); // -> discussion step
      await page.locator('[data-crn="348534"]').click(); // discussion AD01
      await expect(discussionCrumb).toHaveClass(/completed/);

      await page.locator('#wizard-next-btn').click(); // Finish
      await app.saved();

      await app.reload();

      const afterReload = await page.evaluate(() => {
        const svc = window.services;
        const sc = svc.profileStateManager
          .getSelectedCourses()
          .find(c => c.course.id === 'CS-2022-2026');
        return {
          lecture: sc?.selected?.lecture?.crn ?? null,
          discussion: sc?.selected?.discussion?.crn ?? null,
        };
      });
      expect(afterReload.lecture).toBe(348532);
      expect(afterReload.discussion).toBe(348534); // the whole point
      await expect(page.locator('.error-banner')).toHaveCount(0);
    },
  );
});

/**
 * Select a CS course whose first lecture meets on several days including
 * Monday and Friday, with that section chosen, and open the schedule page.
 * Returns the course id its blocks are drawn under.
 */
async function setupSchedule(page: Page): Promise<string> {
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
}

/** Select a course whose lecture step lists sections in more than one term. */
async function openPickerOnLongCourse(page: Page): Promise<void> {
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
  await openPickerOnLongCourse(page);

  // Filtering sections is only on offer inside the picker.
  await page.click('#wizard-filter-btn');
  const modal = page.locator('[data-modal-type="filter-modal"]');
  await expect(modal).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  // Escape was spent on the window above; give it the frames it would need to
  // reach the wizard before judging that the wizard stayed.
  await app.frames();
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
  await setupSchedule(page);
  await openWizard(page);

  await page.locator('.section-block').first().click();
  const modal = page.locator('.section-info-modal');
  await expect(modal).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await app.frames();
  await expect(wizard(page)).toHaveCount(1);
});

test('the wizard and section info show the same compact seat meter', async ({
  page,
}) => {
  const id = await setupSchedule(page);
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

test('section info lists meeting days in week order', async ({ page }) => {
  const id = await setupSchedule(page);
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

test.describe('filtering in the section picker', () => {
  const FILTER_BTN = '#wizard-filter-btn';
  const filterWindow = (page: Page) =>
    page.locator('[data-modal-type="filter-modal"]');
  const cards = (page: Page) => page.locator('[data-crn]');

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
    await openPickerOnLongCourse(page);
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
    await app.frames();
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
