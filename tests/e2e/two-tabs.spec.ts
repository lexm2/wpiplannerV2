import { test as base, expect, type Page } from './fixtures';
import { BOX, PDF_JS_NOISE, box, openSheet, placed, tile } from './degreePage';

/**
 * The planner open in two tabs of one browser: neither may write its older
 * copy over what the other saved.
 */

const test = base.extend<{ openTab: () => Promise<Page> }>({
  /** Another tab with the planner started, held to the same clean console. */
  openTab: async ({ context }, use) => {
    const errors: string[] = [];
    await use(async () => {
      const tab = await context.newPage();
      tab.on('pageerror', error => errors.push(error.message));
      await tab.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
      await tab.goto('/wpiplannerV2/');
      await ready(tab);
      return tab;
    });
    expect(errors, 'errors in another tab').toEqual([]);
  },
});

const ready = (tab: Page) => tab.evaluate(() => window.appReady);
const saved = (tab: Page) =>
  tab.waitForFunction(
    () => !window.services.profileStateManager.hasPendingSaves(),
  );
const names = (tab: Page) =>
  tab.evaluate(() =>
    window.services.profileStateManager.getAllSchedules().map(s => s.name),
  );
async function rename(tab: Page, name: string): Promise<void> {
  await tab.evaluate(to => {
    const { profileStateManager } = window.services;
    const { id } = profileStateManager.getActiveSchedule()!;
    profileStateManager.renameSchedule(id, to);
  }, name);
  await saved(tab);
}

test('each tab shows the other’s edits, and undo leaves them alone', async ({
  app,
  page,
  openTab,
}) => {
  await app.open();
  await app.saved();
  const other = await openTab();

  await rename(page, 'Renamed here');
  await expect.poll(() => names(other)).toEqual(['Renamed here']);
  await other.evaluate(() =>
    window.services.scheduleManagementService.createNewSchedule('From there'),
  );
  await saved(other);
  await expect.poll(() => names(page)).toEqual(['Renamed here', 'From there']);

  await page.evaluate(() => window.services.profileStateManager.undo());
  await saved(page);
  expect(await names(await openTab())).toEqual(['Renamed here', 'From there']);

  // The other tab deletes the schedule this one has open.
  await other.evaluate(() => {
    const { profileStateManager } = window.services;
    const gone = profileStateManager
      .getAllSchedules()
      .find(s => s.name === 'Renamed here')!;
    profileStateManager.deleteSchedule(gone.id);
  });
  await expect.poll(() => names(page)).toEqual(['From there']);
  expect(
    await page.evaluate(
      () => window.services.profileStateManager.getActiveSchedule()?.name,
    ),
  ).toBe('From there');
});

for (const action of ['edit', 'delete'] as const) {
  test(`a stale ${action} is refused, and the student is told`, async ({
    app,
    page,
    openTab,
  }) => {
    // A tab that missed the message, as one waking from sleep can.
    await page.addInitScript(() => {
      window.BroadcastChannel = class {
        postMessage(): void {}
        close(): void {}
      } as unknown as typeof BroadcastChannel;
    });
    await app.open();
    await app.saved();
    if (action === 'delete') {
      await page.evaluate(() =>
        window.services.profileStateManager.createSchedule('Spare'),
      );
      await app.saved();
    }
    const other = await openTab();
    await rename(other, 'Newer');
    if (action === 'edit') await rename(page, 'Stale');
    else {
      await page.evaluate(() => {
        const psm = window.services.profileStateManager;
        psm.deleteSchedule(psm.getActiveSchedule()!.id);
      });
      await app.saved();
    }
    const expected = action === 'edit' ? ['Newer'] : ['Newer', 'Spare'];

    const notice = page.getByRole('dialog', {
      name: 'Schedule changed in another tab',
    });
    await expect(notice).toContainText(
      action === 'edit' ? 'was not saved' : 'was not deleted',
    );
    expect((await names(page)).sort()).toEqual(expected);
    await notice.getByRole('button', { name: 'OK' }).click();
    await expect(notice).toBeHidden();
    expect((await names(await openTab())).sort()).toEqual(expected);
  });
}

test('Clear All Data leaves both tabs on one fresh schedule', async ({
  app,
  page,
  openTab,
}) => {
  await app.open();
  await app.select(['CS 2102']);
  await rename(page, 'Old plan');
  await app.saved();
  const other = await openTab();
  for (const tab of [page, other])
    await tab.evaluate(() => Object.assign(window, { beforeClear: true }));

  await page.click('#settings-menu-btn');
  await page.click('#clear-all-data-btn');
  await page
    .getByRole('dialog', { name: 'Clear all data' })
    .getByRole('button', { name: 'Clear everything' })
    .click();

  for (const tab of [page, other]) {
    await tab.waitForFunction(
      () => !('beforeClear' in window) && 'appReady' in window,
    );
    await ready(tab);
    await saved(tab);
    expect(await names(tab)).toEqual(['My Schedule']);
  }
  expect(await names(await openTab())).toEqual(['My Schedule']);
});

test.describe('the Degree page', () => {
  test.use({ expectedConsole: PDF_JS_NOISE });

  test('keeps the courses placed in either tab', async ({
    app,
    page,
    openTab,
  }) => {
    await openSheet(app, page, ['CS 3733']);
    const other = await openTab();
    await other.click('#degree-tab');
    await expect(placed(other, BOX.systems)).toContainText('CS 3013');

    await tile(page, 'CS 3733').click();
    await box(page, BOX.design).click();
    await expect(placed(page, BOX.design)).toContainText('CS 3733');
    await expect(placed(other, BOX.design)).toContainText('CS 3733');

    await tile(other, 'MA 1021').click();
    await box(other, BOX.free).click();
    await expect(placed(page, BOX.free)).toContainText('MA 1021');

    await app.reload();
    await page.click('#degree-tab');
    await expect(placed(page, BOX.design)).toContainText('CS 3733');
    await expect(placed(page, BOX.free)).toContainText('MA 1021');
  });
});
