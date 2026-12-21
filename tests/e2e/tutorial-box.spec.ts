import { test, expect, type App, type Page } from './fixtures';
import {
  SETTLE_MS,
  expectStep,
  firstVisit,
  walkTo,
  FIND,
  LOST,
} from './tutorialExpect';

/**
 * Where the tutorial's box sits: off the controls it points at and the ones it
 * would hide, and where the student left it.
 */

test.use({ viewport: { width: 1280, height: 800 } });

/** Drag by the title to put the popup's top left at the requested point. */
async function dragBox(page: Page, x: number, y: number) {
  const box = page.locator('[data-tutorial-box]');
  const start = (await box.boundingBox())!;
  const title = (await box.locator('[class*="title"]').first().boundingBox())!;
  const gripX = title.x + title.width / 2;
  const gripY = title.y + title.height / 2;
  await page.mouse.move(gripX, gripY);
  await page.mouse.down();
  await page.mouse.move(x + gripX - start.x, y + gripY - start.y, { steps: 5 });
  await page.mouse.up();
  return (await box.boundingBox())!;
}

test.describe('where the box sits', () => {
  /** Reach the step that shows the schedule list, with the student's own plans. */
  async function showScheduleList(
    app: App,
    page: Page,
    plans: number,
  ): Promise<void> {
    await app.open();
    await page.evaluate(async n => {
      const s = window.services;
      for (let i = 1; i <= n; i++) {
        await s.scheduleManagementService.createNewSchedule(`Plan ${i}`);
      }
      await s.tutorial?.start('schedules');
      s.tutorial?.service.nextStep();
    }, plans);
    await expect(page.locator('.schedule-item').first()).toBeVisible();
    await expectStep(page, 'schedules#1');
  }

  /** Names of the things in the schedule window that the box is on top of. */
  function coveredInWindow(page: Page): Promise<string[]> {
    return page.evaluate(() => {
      const box = document
        .querySelector('[data-tutorial-box]')!
        .getBoundingClientRect();
      const dialog = document.querySelector('.schedule-picker-modal-dialog')!;
      return [...dialog.querySelectorAll('button, .schedule-item')]
        .filter(el => {
          const r = el.getBoundingClientRect();
          return !(
            box.right <= r.left ||
            box.left >= r.right ||
            box.bottom <= r.top ||
            box.top >= r.bottom
          );
        })
        .map(el => el.textContent.trim());
    });
  }

  for (const [width, height] of [
    [1920, 1080],
    [1280, 800],
    [1024, 768],
    [600, 800],
  ] as const) {
    test.describe(`${width}x${height}`, () => {
      test.use({ viewport: { width, height } });

      test('stays off the schedule rows and the window buttons', async ({
        app,
        page,
      }) => {
        await showScheduleList(app, page, 0);
        await expect.poll(() => coveredInWindow(page)).toEqual([]);
      });
    });
  }

  test('with a full list it still covers no button', async ({ app, page }) => {
    await showScheduleList(app, page, 12);
    await expect
      .poll(async () =>
        (await coveredInWindow(page)).filter(name => !/^Plan|^My/.test(name)),
      )
      .toEqual([]);
  });

  test('leaves a spot the student dragged it to, unless the target needs it', async ({
    app,
    page,
  }) => {
    await showScheduleList(app, page, 0);
    const box = page.locator('[data-tutorial-box]');
    await expect.poll(() => coveredInWindow(page)).toEqual([]);
    await app.settled(); // done scaling in

    // A finger drags it too, but only if the header opts out of panning the
    // page.
    await expect(box.locator('[data-tutorial-find]').locator('..')).toHaveCSS(
      'touch-action',
      'none',
    );

    // Drag it over New Schedule, which this step doesn't point at.
    const button = (await page.locator('#new-schedule-btn').boundingBox())!;
    const dropped = await dragBox(page, button.x, button.y - 24);
    await page.waitForTimeout(SETTLE_MS);
    expect(await box.boundingBox()).toEqual(dropped);

    // The step that does point at New Schedule moves it off.
    await page.evaluate(() => {
      const svc = window.services.tutorial?.service;
      svc?.nextStep();
      svc?.nextStep();
    });
    await expectStep(page, 'schedules#3');
    await expect
      .poll(() => coveredInWindow(page))
      .not.toContain('New Schedule');
  });

  test('reading highlights leave the panels and their contents in place', async ({
    app,
    page,
  }) => {
    await firstVisit(app, page);
    for (const key of ['welcome#1', 'welcome#3']) {
      await walkTo(page, key);
      const sizes = await page.locator('[data-tutorial-about]').evaluate(el => {
        const bounds = () =>
          [el, el.firstElementChild!].map(node =>
            node.getBoundingClientRect().toJSON(),
          );
        const highlighted = bounds();
        el.removeAttribute('data-tutorial-about');
        const plain = bounds();
        el.setAttribute('data-tutorial-about', '');
        return { highlighted, plain };
      });
      expect(sizes.highlighted).toEqual(sizes.plain);
    }
  });

  test('a course can scroll behind the box until Find Element is used', async ({
    app,
    page,
  }) => {
    await firstVisit(app, page);
    await walkTo(page, 'welcome#2');
    const box = page.locator('[data-tutorial-box]');
    const course = page.locator('[data-course-id="TUT-2001"] [data-open-btn]');
    await app.settled();
    const code = (await course.boundingBox())!;
    const popup = (await box.boundingBox())!;
    const list = (await page.locator('#course-container').boundingBox())!;
    const before = await dragBox(page, list.x, code.y - popup.height - 10);
    const bottom = before.y + before.height;
    expect(bottom).toBeLessThan(code.y);
    await page.mouse.move(list.x + list.width / 2, list.y + list.height / 2);
    await page.mouse.wheel(0, Math.ceil(code.y + code.height - bottom));
    await expect
      .poll(() =>
        course.evaluate(el => {
          const r = el.getBoundingClientRect();
          return !!document
            .elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
            ?.closest('[data-tutorial-box]');
        }),
      )
      .toBe(true);
    await expect(page.locator(LOST)).toBeVisible({ timeout: 4000 });
    expect(await box.boundingBox()).toMatchObject({ x: before.x, y: before.y });
    await page.click(FIND);
    await course.click();
    await expectStep(page, 'welcome#3');
  });

  test('scrolling a list under it does not send it anywhere', async ({
    app,
    page,
  }) => {
    await showScheduleList(app, page, 12);
    const box = page.locator('[data-tutorial-box]');
    await page.waitForTimeout(SETTLE_MS);
    const before = await box.boundingBox();
    await page
      .locator('.schedule-picker-modal-dialog .schedule-list')
      .evaluate(list => (list.scrollTop = 200));
    await page.waitForTimeout(800);
    expect(await box.boundingBox()).toEqual(before);
  });
});
