import { test, expect, type Page } from './fixtures';
import {
  SKIP,
  NEXT,
  FIND,
  LOST,
  firstVisit,
  returningStudent,
  startFromMenu,
  doStep,
  expectAppMatchesTutorial,
  expectStep,
  walkTo,
  filters,
  saveRanking,
  schedules,
} from './tutorialExpect';
import type { RankingPreferences } from '../../src/services/scheduling/rankingPreferences';

/**
 * How the steps behave when followed, and when not: each click does what its
 * step says, a stray one is put right, and a step finds its target again after
 * a window closes or the layout changes.
 */

test.use({ viewport: { width: 1280, height: 800 } });

const picksOfFirstCourse = (page: Page) =>
  page.evaluate(() => {
    const sc = window.services.courseSelectionService
      .getSelectedCourses()
      .find(c => c.course.id === 'TUT-2001');
    if (!sc) throw new Error('TUT-2001 is not selected');
    return [sc.selected.lecture?.number, sc.selected.lab?.number];
  });

test('each click does what its step says', async ({ app, page }) => {
  await firstVisit(app, page);
  await walkTo(page, 'filtering#2');
  await doStep(page);
  expect((await filters(page)).term).toEqual({ terms: ['B'] });
  await expect(page.locator('#avoid-conflicts-filter')).not.toBeChecked();
  await expectStep(page, 'filtering#3');
  await doStep(page);
  await expect(page.locator('#avoid-conflicts-filter')).toBeChecked();
  expect((await filters(page)).periodConflict?.avoidConflicts).toBe(true);
  await expectAppMatchesTutorial(page);

  const earlyHigh = page.locator(
    '[data-ranking="earlyClasses"] input[value="high"]',
  );
  await walkTo(page, 'autoSchedule#4');
  await expect(earlyHigh).not.toBeChecked();
  await doStep(page);
  await expect(earlyHigh).toBeChecked();
  await expectAppMatchesTutorial(page);

  await doStep(page);
  await expectStep(page, 'autoSchedule#6');
  await expect(page.locator('.schedule-result-status')).toBeVisible();
  await expect(page.locator('.error-banner')).toHaveCount(0);
  await expectAppMatchesTutorial(page);
  // Generating kept the picks the student made by real clicks.
  expect(await picksOfFirstCourse(page)).toEqual(['TCL01', 'TCX03']);
});

test('a stray click is put right by the next step', async ({ app, page }) => {
  await firstVisit(app, page);

  // A course removed behind the tutorial's back comes back.
  await walkTo(page, 'welcome#6');
  await page.evaluate(async () => {
    const s = window.services;
    const sc = s.courseSelectionService.getSelectedCourses()[0];
    await s.courseSelectionService.unselectCourse(sc.course);
  });
  await page.locator(NEXT).click();
  await expectStep(page, 'welcome#7');
  await expectAppMatchesTutorial(page);

  // A filter the step never asked for goes.
  await page.evaluate(() => window.services.tutorial?.start('filtering'));
  await expectStep(page, 'filtering#0');
  await walkTo(page, 'filtering#2');
  await page.evaluate(() =>
    window.services.filterService.addFilter('availability', {
      availableOnly: true,
    }),
  );
  await doStep(page);
  await expectStep(page, 'filtering#3');
  await expectAppMatchesTutorial(page);
  expect(Object.keys(await filters(page))).not.toContain('availability');
});

test('generating by pressing Next all the way keeps the picks the student made', async ({
  app,
  page,
}) => {
  await firstVisit(app, page);
  await page.evaluate(() => window.services.tutorial?.start('autoSchedule'));
  await expectStep(page, 'autoSchedule#0');
  for (let i = 1; i <= 6; i++) {
    await page.locator(NEXT).click();
    await expectStep(page, `autoSchedule#${i}`);
    await expectAppMatchesTutorial(page);
  }

  await expect(page.locator('.schedule-result-status')).toBeVisible();
  expect(await picksOfFirstCourse(page)).toEqual(['TCL01', 'TCX03']);
});

test('a student with their own ranking sees the defaults, then gets theirs back', async ({
  app,
  page,
}) => {
  const importance = (key: keyof RankingPreferences) =>
    page.evaluate(
      k =>
        window.services.profileStateManager.getPreferences().autoSchedule?.[k]
          ?.importance,
      key,
    );

  await returningStudent(app, page);
  await saveRanking(page, {
    openSeats: { importance: 'off' },
    lateClasses: { importance: 'high', after: '17:00' },
  });

  await startFromMenu(page, 'autoSchedule');
  await walkTo(page, 'autoSchedule#3');
  await expect(
    page.locator('[data-ranking="openSeats"] input[value="high"]'),
  ).toBeChecked();
  await expect(
    page.locator('[data-ranking="lateClasses"] input[value="off"]'),
  ).toBeChecked();

  await page.click(SKIP);
  await expect(page.locator(SKIP)).toHaveCount(0);
  await expect.poll(() => importance('openSeats')).toBe('off');
  expect(await importance('lateClasses')).toBe('high');
});

test('a course the student was reading is shown again afterwards', async ({
  app,
  page,
}) => {
  await returningStudent(app, page);
  const description = () => page.locator('#course-description').textContent();
  await page.locator('[data-course-id] [data-open-btn]').nth(2).click();
  await expect.poll(description).toBeTruthy();
  const before = await description();

  await startFromMenu(page, 'welcome');
  await walkTo(page, 'welcome#3');
  await expect.poll(description).not.toBe(before);

  await page.click(SKIP);
  await expect(page.locator(SKIP)).toHaveCount(0);
  await expect.poll(description).toBe(before);
});

test('a step that only reads carries the outline on Next, and marks what it describes', async ({
  app,
  page,
}) => {
  await firstVisit(app, page);
  const outlined = (selector: string) =>
    page.locator(`${selector} .tutorial-highlight-svg`);

  await expectStep(page, 'welcome#0');
  await expect(outlined(NEXT)).toBeAttached();

  await walkTo(page, 'welcome#3');
  await expect(outlined(NEXT)).toBeAttached();
  // What the text describes gets its own look, not the one that means "click".
  await expect(outlined('#course-description')).toHaveCount(0);
  const about = page.locator('#course-description');
  await expect(about).toHaveAttribute('data-tutorial-about');
  await expect(about).toHaveCSS('outline-style', 'solid');
  const marked = page.locator('[data-tutorial-about]');
  await expect(marked).toHaveCount(1);

  // Lost and brought back: a fresh element, and the mark is on it.
  await page.evaluate(() => {
    const el = document.querySelector('#course-description')!;
    const parent = el.parentElement!;
    const twin = el.cloneNode(true) as Element;
    twin.removeAttribute('data-tutorial-about');
    el.remove();
    parent.appendChild(twin);
  });
  await expect(about).toHaveAttribute('data-tutorial-about');

  // It leaves with its step, and with the tutorial.
  await page.click(NEXT);
  await expectStep(page, 'welcome#4');
  await expect(marked).toHaveCount(0);
  await page.evaluate(() => window.services.tutorial?.start('welcome'));
  await walkTo(page, 'welcome#3');
  await expect(marked).toHaveCount(1);
  await page.click(SKIP);
  await expect(marked).toHaveCount(0);
});

test('a section card clears the footer, and double-clicking it counts as one click', async ({
  app,
  page,
}) => {
  await firstVisit(app, page);
  await walkTo(page, 'welcome#7');

  // The card the step points at is scrolled clear of the footer over the list.
  const card = page.locator('[data-crn="100108"]');
  const footer = page.locator('[class*="wizard-footer"]');
  await expect
    .poll(async () => {
      const [c, f] = await Promise.all([
        card.boundingBox(),
        footer.boundingBox(),
      ]);
      return c && f && c.y + c.height <= f.y;
    })
    .toBe(true);

  await card.dblclick();

  await expectStep(page, 'welcome#8');
  // Still picked, so the wizard still offers the step's Next.
  await expect(page.locator('#wizard-next-btn')).toBeVisible();

  // Unpicking it later, on purpose, loses that button; the step can bring it back.
  await card.click();
  await expect(page.locator(LOST)).toBeVisible({ timeout: 4_000 });
  await page.click(FIND);
  await page.locator('#wizard-next-btn').click();
  await expectStep(page, 'welcome#9');
});

test('Find Element brings back what the student closed or left', async ({
  app,
  page,
}) => {
  await firstVisit(app, page);

  // Closed the window the step works in.
  await walkTo(page, 'welcome#7');
  await expect(page.locator(LOST)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-crn="100108"]')).toHaveCount(0);
  await expect(page.locator(LOST)).toBeVisible({ timeout: 4_000 });
  await page.click(FIND);
  await page.locator('[data-crn="100108"]').click();
  await expectStep(page, 'welcome#8');

  // Wandered off to another page.
  await page.evaluate(() => window.services.tutorial?.start('welcome'));
  await expectStep(page, 'welcome#0');
  await walkTo(page, 'welcome#6');
  const target = page.locator(
    '.schedule-course-item[data-course-id="TUT-2001"]',
  );
  await page.click('#planner-tab');
  await expect(target).toBeHidden();
  await page.click(FIND);
  await expect(target).toBeVisible();
  await target.click();
  await expectStep(page, 'welcome#7');
});

test('the keyboard can reach Next from a step inside a window', async ({
  app,
  page,
}) => {
  await firstVisit(app, page);
  await page.evaluate(() => window.services.tutorial?.start('schedules'));
  await expectStep(page, 'schedules#0');
  await doStep(page);
  await expect(page.locator('.schedule-picker-modal-dialog')).toBeVisible();

  const onNext = () =>
    page.evaluate(
      () => !!document.activeElement?.hasAttribute('data-tutorial-next'),
    );
  const inScope = () =>
    page.evaluate(
      () =>
        !!document.activeElement?.closest(
          '[data-tutorial-box], .schedule-picker-modal-dialog',
        ),
    );

  let reached = false;
  for (let i = 0; i < 40 && !reached; i++) {
    await page.keyboard.press('Tab');
    expect(await inScope()).toBe(true);
    reached = await onNext();
  }
  expect(reached).toBe(true);

  // Tab round again stays in the window and the box, both ways.
  await page.keyboard.press('Tab');
  expect(await inScope()).toBe(true);
  await page.keyboard.press('Shift+Tab');
  expect(await onNext()).toBe(true);

  await page.keyboard.press('Enter');
  await expectStep(page, 'schedules#2');
});

test.describe('tutorial file missing', () => {
  test.use({ expectedConsole: /Could not start the welcome tutorial/ });

  test('a first visit carries on without it', async ({ app, page }) => {
    await page.route('**/tutorial-courses.json', route => route.abort());
    await app.open({ firstVisit: true });
    await expect(page.locator('[data-course-id]').first()).toBeVisible();

    await expect(page.locator('.error-banner')).toHaveCount(0);
    await expect(page.locator(SKIP)).toHaveCount(0);
    // So the next visit tries again.
    expect(
      await page.evaluate(() => localStorage.getItem('wpi_visited')),
    ).toBeNull();
  });
});

test('tutorial courses follow the catalog into a later year', async ({
  app,
  page,
}) => {
  await page.route('**/tutorial-courses.json', async route => {
    const response = await route.fetch();
    const json = await response.json();
    for (const course of json.courses) course.academicYear = 2019;
    await route.fulfill({ response, json });
  });
  await firstVisit(app, page);
  await doStep(page);
  await expect(
    page.locator('[data-course-id="TUT-2001"] [data-select-btn]'),
  ).toBeVisible();
});

// The first-visit tutorial can still be loading when the student picks one from
// the list.
test('starting a tutorial while one is starting runs just the one', async ({
  app,
  page,
}) => {
  await returningStudent(app, page);
  await page.evaluate(() => {
    const { tutorial } = window.services;
    void tutorial?.start('welcome');
    void tutorial?.start('schedules');
  });
  await expectStep(page, 'welcome#0');
  await expect
    .poll(() => schedules(page))
    .toEqual({
      names: ['My Schedule', 'My Real Plan', 'Tutorial'],
      active: 'Tutorial',
    });
});

test('a step follows its target across a breakpoint', async ({ app, page }) => {
  await firstVisit(app, page);

  // The header folds Schedules into the gear menu.
  await page.evaluate(() => window.services.tutorial?.start('schedules'));
  await expectStep(page, 'schedules#0');
  await page.setViewportSize({ width: 1100, height: 800 });
  const gear = page.locator('#settings-menu-btn');
  await expect(gear.locator('.tutorial-highlight-svg')).toBeAttached();
  await gear.click();
  await expect(
    page.locator('#settings-schedules-btn .tutorial-highlight-svg'),
  ).toBeAttached();
  await page.click('#settings-schedules-btn');
  await expectStep(page, 'schedules#1');
  await page.click(SKIP);

  // The schedule sidebar turns into a drawer.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => window.services.tutorial?.start('welcome'));
  await walkTo(page, 'welcome#6');
  await page.setViewportSize({ width: 900, height: 800 });
  const target = page.locator(
    '.schedule-course-item[data-course-id="TUT-2001"]',
  );
  await target.click();
  await expectStep(page, 'welcome#7');
});
