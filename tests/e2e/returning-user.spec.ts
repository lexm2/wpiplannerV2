import { test, expect, type App, type Page } from './fixtures';
import legacyRows from '../fixtures/legacy-schedules.json' with { type: 'json' };

/**
 * A schedule an earlier release saved, whose courses have since left the
 * catalog. Those stay as stored, so everything that reads a course has to
 * cope with the stored copy: one field it lacked once kept every page but
 * Classes from opening.
 */
const { schedule } = legacyRows.find(r => r.schedule.name === 'v3-edge-cases')!;

test.use({
  expectedConsole:
    /not found in catalog, keeping original|Discarding a stored degree config/,
});

/** A visit that finds that schedule, and the old Degree page's layout. */
async function storeOldData(app: App, page: Page): Promise<void> {
  await app.open();
  await app.saved();
  await page.evaluate(async stored => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('wpi-planner-db');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error!);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('schedules', 'readwrite');
      tx.objectStore('schedules').put({
        id: stored.id,
        timestamp: Date.now(),
        compressed: false,
        schemaVersion: 3,
        serializedData: JSON.stringify(stored),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error!);
    });
    db.close();
    localStorage.setItem('wpi-planner-active-schedule-id', stored.id);
    // The old Degree page's layout, which has a notice of its own.
    localStorage.setItem(
      'wpi-planner-degree-buckets',
      JSON.stringify({ schemaVersion: 1, assignments: {} }),
    );
  }, schedule);
}

test('both notices outlast the welcome tutorial starting', async ({
  app,
  page,
}) => {
  await storeOldData(app, page);
  // Saved by a visit that never got as far as the tutorial.
  await page.addInitScript(() => localStorage.removeItem('wpi_visited'));
  await app.reload();
  await expect(
    page.getByRole('button', { name: 'Skip tutorial' }),
  ).toBeVisible();
  for (const name of [
    'Your saved schedules have changed',
    'The Degree page has changed',
  ]) {
    const notice = page.getByRole('dialog', { name });
    await notice.getByRole('button', { name: 'OK' }).click();
    await expect(notice).toBeHidden();
  }
});

test('a schedule of courses no longer in the catalog still opens', async ({
  app,
  page,
}) => {
  await storeOldData(app, page);
  await app.reload();
  // Two things to tell, one after the other.
  const notice = (title: string) => page.getByRole('dialog', { name: title });
  const changed = notice('Your saved schedules have changed');
  const degree = notice('The Degree page has changed');
  await expect(changed).toContainText('AE2320');
  await changed.getByRole('button', { name: 'OK' }).click();
  await expect(degree).toBeVisible();
  await expect(changed).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(degree).toBeHidden();

  await page.click('#schedule-tab');
  await expect(page.locator('#schedule-page')).toBeVisible();
  await page.click('#degree-tab');
  await expect(page.locator('#degree-page')).toBeVisible();

  // Neither is told again.
  await app.reload();
  await app.frames();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
