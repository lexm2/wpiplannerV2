import { test, expect, type Page } from './fixtures';
import { IPHONE_UA, PHONE } from './devices';

/**
 * Narrow windows and phones. Below 1250px the header collapses everything but
 * the settings gear, and below 1024px the schedule sidebar is hidden, so the
 * controls that remain have to stay reachable.
 */

/** The element a tap at the centre of `selector` would actually land on. */
async function hitTargetAtCentre(page: Page, selector: string) {
  return page.evaluate(sel => {
    const el = document.querySelector(sel)!;
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    return {
      ok: !!hit && (hit === el || el.contains(hit)),
      hit: hit ? `${hit.tagName}#${hit.id}.${hit.className}` : null,
    };
  }, selector);
}

for (const device of ['phone UA', 'desktop UA'] as const) {
  test.describe(`at 390x844 with a ${device}`, () => {
    test.use({
      viewport: PHONE,
      hasTouch: device === 'phone UA',
      ...(device === 'phone UA' ? { userAgent: IPHONE_UA } : {}),
    });

    test(
      'the settings gear is the hit target and opens its menu',
      { tag: device === 'phone UA' ? '@quick' : [] },
      async ({ app, page }) => {
        await app.open();
        // Both get the phone layout: the class follows a phone UA or a width of
        // 560px or less, so a 390px desktop window has it too.
        expect(
          await page.evaluate(() =>
            document.documentElement.classList.contains('is-mobile'),
          ),
        ).toBe(true);

        const gear = page.locator('.settings-menu-btn');
        await expect(gear).toBeVisible();
        const gearHit = await hitTargetAtCentre(page, '.settings-menu-btn');
        expect(gearHit.ok, `gear covered by ${gearHit.hit}`).toBe(true);

        // No force: Playwright refuses the click if another element is on top.
        await gear.click({ timeout: 5000 });
        await expect(page.locator('.settings-dropdown-menu')).toBeVisible();

        // Every page tab must stay tappable too.
        for (const tab of ['#planner-tab', '#schedule-tab', '#degree-tab']) {
          const tabHit = await hitTargetAtCentre(page, tab);
          expect(tabHit.ok, `${tab} covered by ${tabHit.hit}`).toBe(true);
        }
      },
    );
  });
}

// Both kinds of window above get the same layout, so the rest is checked once.
test.describe('on a phone', () => {
  test.use({ viewport: PHONE, hasTouch: true, userAgent: IPHONE_UA });

  // The header is one bar along the bottom here: nothing above the page,
  // the tabs in the same place on every page, and no page content running
  // underneath it.
  test('the header is a bottom bar on every page', async ({ app, page }) => {
    await app.open();
    let tabsAt: string | null = null;
    for (const tab of ['#planner-tab', '#schedule-tab', '#degree-tab']) {
      await page.click(tab);
      const box = await page.evaluate(() => {
        const r = document
          .querySelector('.app-header')!
          .getBoundingClientRect();
        const tabs = document
          .querySelector('.nav-tabs-pill')!
          .getBoundingClientRect();
        const body = [...document.querySelectorAll<HTMLElement>('.app-body')]
          .find(el => el.offsetParent !== null)!
          .getBoundingClientRect();
        return {
          left: r.left,
          width: r.width,
          bottomGap: window.innerHeight - r.bottom,
          bodyTop: body.top,
          overlap: body.bottom - r.top,
          vw: window.innerWidth,
          tabs: `${tabs.left},${tabs.width}`,
        };
      });
      expect(box.left, `${tab} page`).toBe(0);
      expect(box.width, `${tab} page`).toBe(box.vw);
      expect(box.bottomGap, `${tab} page`).toBe(0);
      expect(box.bodyTop, `${tab} page`).toBe(0);
      expect(box.overlap, `${tab} page`).toBeLessThanOrEqual(0);
      tabsAt ??= box.tabs;
      expect(box.tabs, `${tab} page`).toBe(tabsAt);
      // The schedule opens on one term.
      if (tab === '#schedule-tab')
        await expect(page.locator('[data-focused-term]')).toBeVisible();
    }
  });

  test('course names wrap instead of being cut off', async ({ app, page }) => {
    await app.open();
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('[data-course-item]')]
        .slice(0, 20)
        .map(el => el.querySelector<HTMLElement>('[class*="course-name"]')!)
        .filter(t => t.scrollWidth > t.clientWidth)
        .map(t => t.textContent),
    );
    expect(clipped).toEqual([]);
  });
});

/**
 * Select a lecture-only course with at least two lectures in one term, on its
 * first lecture, and open the Schedule page. Returns the course id and the
 * crn of a different lecture to switch to.
 */
async function scheduleOneCourse(
  page: Page,
): Promise<{ id: string; otherCrn: string }> {
  const picked = await page.evaluate(async () => {
    const s = window.services;
    const course = s.courseDataService
      .getAllDepartments()
      .flatMap(d => d.courses)
      .find(
        c =>
          (c.lectures?.length ?? 0) >= 2 &&
          !c.standaloneLabs?.length &&
          c.lectures?.every(
            l => !l.compatibleDiscussions.length && !l.compatibleLabs.length,
          ) &&
          c.lectures?.[1]?.section.computedTerm ===
            c.lectures?.[0]?.section.computedTerm,
      );
    const [first, second] = course?.lectures ?? [];
    if (!course || !first || !second)
      throw new Error('No course has two lectures');
    await s.courseSelectionService.selectCourse(course);
    await s.courseSelectionService.setSelectedSection(
      course,
      first.section.number,
    );
    return {
      id: course.id,
      otherCrn: String(second.section.crn),
    };
  });
  await page.click('#schedule-tab');
  return picked;
}

const selectedLectureCrn = (page: Page, id: string) =>
  page.evaluate(
    courseId =>
      String(
        window.services.courseSelectionService
          .getSelectedCourses()
          .find(sc => sc.course.id === courseId)?.selected.lecture?.crn,
      ),
    id,
  );

test('narrowing a wide window to phone width focuses one term', async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await app.open();
  await page.click('#schedule-tab');
  await expect(page.locator('[data-focused-term]')).toHaveCount(0);

  await page.setViewportSize(PHONE);
  await expect(page.locator('[data-focused-term="A"]')).toBeVisible();
});

const WIZARD_CASES = [
  { name: '1000x700 window', viewport: { width: 1000, height: 700 } },
  { name: 'phone', viewport: PHONE, userAgent: IPHONE_UA, hasTouch: true },
];

for (const { name, ...options } of WIZARD_CASES) {
  test.describe(`on a ${name}`, () => {
    test.use(options);

    async function openChangeSections(page: Page, id: string) {
      await page
        .locator(`.section-block[data-course-id="${id}"]`)
        .first()
        .click();
      await page.getByRole('button', { name: 'Change Sections' }).click();
    }

    test('Change Sections opens a usable wizard', async ({ app, page }) => {
      await app.open();
      const { id, otherCrn } = await scheduleOneCourse(page);
      await openChangeSections(page, id);

      const card = page.locator(`[data-crn="${otherCrn}"]`);
      await expect(card).toBeVisible({ timeout: 5000 });
      await card.click({ timeout: 5000 });
      await page.locator('#wizard-next-btn').click({ timeout: 5000 });

      await expect(card).toBeHidden();
      expect(await selectedLectureCrn(page, id)).toBe(otherCrn);
    });

    // Either way out puts the narrow layout back. The wizard's drawer is the
    // schedule sidebar's drawer, so Escape must take the wizard with it rather
    // than leave it open out of sight.
    test('Cancel or Escape closes the wizard and its drawer together', async ({
      app,
      page,
    }) => {
      await app.open();
      const { id } = await scheduleOneCourse(page);
      for (const close of ['Cancel', 'Escape']) {
        await openChangeSections(page, id);
        await expect(page.locator('.sidebar-panel')).toBeVisible();
        if (close === 'Cancel')
          await page
            .locator('.sidebar-panel')
            .getByRole('button', { name: 'Cancel', exact: true })
            .click({ timeout: 5000 });
        else await page.keyboard.press('Escape');

        await expect(page.locator('.schedule-sidebar')).toBeHidden();
        await expect(page.locator('.sidebar-panel')).toHaveCount(0);
        const grid = await hitTargetAtCentre(page, '.schedule-main');
        expect(grid.ok, `${close}: grid covered by ${grid.hit}`).toBe(true);
      }
    });
  });
}

/** Where the Classes page's panels are drawers, List/Grid is switched from
 * the settings menu. */
test.describe('Classes toolbar at 755x755', () => {
  test.use({ viewport: { width: 755, height: 755 } });

  test('List/Grid move to the settings menu', async ({ app, page }) => {
    await app.open();
    await page.locator('#settings-menu-btn').click();
    await expect(page.locator('#settings-view-btn')).toHaveText('Grid View');
    await page.locator('#settings-view-btn').click();
    await expect(page.locator('[class*="course-grid"]')).toBeVisible();

    await page.locator('#settings-menu-btn').click();
    await expect(page.locator('#settings-view-btn')).toHaveText('List View');
  });
});

/**
 * The right panel defaults to 700px, which on a 1280px laptop left the course
 * list ~270px wide: names cut to "El…" and no List/Grid toggle. The default
 * has to give way to the list there, while a dragged width still wins.
 */
test.describe('Classes page at 1280x720', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  const widths = (page: Page) =>
    page.evaluate(() => {
      const w = (sel: string) =>
        Math.round(document.querySelector(sel)!.getBoundingClientRect().width);
      return { list: w('.main-content'), panel: w('[data-right-panel]') };
    });

  test('the course list keeps a usable width by default', async ({
    app,
    page,
  }) => {
    await app.open();
    const { list, panel } = await widths(page);
    expect(list, `list ${list}px beside a ${panel}px panel`).toBeGreaterThan(
      500,
    );
    expect(panel).toBeGreaterThanOrEqual(360);
    await page.locator('#settings-menu-btn').click();
    await expect(page.locator('#settings-view-btn')).toBeVisible();

    // The course name is not cut down to a couple of letters.
    const name = page.locator('[data-course-item]').first().getByText(/\w{6}/);
    await expect(name.first()).toBeVisible();
  });

  test('a stored drag width still wins', async ({ app, page }) => {
    await page.addInitScript(() =>
      localStorage.setItem('wpi-planner-width-right-panel', '560'),
    );
    await app.open();
    expect((await widths(page)).panel).toBe(560);
  });

  test('a stored width that would squeeze the list is repaired, and double-click resets it', async ({
    app,
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem('wpi-planner-width-right-panel', '640'),
    );
    await app.open();
    const { panel, list } = await widths(page);
    expect(list).toBeGreaterThanOrEqual(400);
    expect(panel).toBeLessThan(640);
    expect(
      await page.evaluate(() =>
        localStorage.getItem('wpi-planner-width-right-panel'),
      ),
    ).toBe(String(panel));

    // Double-click returns to the adaptive default.
    await page.locator('[data-right-panel] .resize-handle').dblclick();
    expect((await widths(page)).list).toBeGreaterThan(500);
  });
});
