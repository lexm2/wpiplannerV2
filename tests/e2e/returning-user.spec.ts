import { test, expect } from './fixtures';
import legacyRows from '../fixtures/legacy-schedules.json' with { type: 'json' };

/**
 * A schedule an earlier release saved, whose courses have since left the
 * catalog. Those stay as stored, so everything that reads a course has to
 * cope with the stored copy: one field it lacked once kept every page but
 * Classes from opening.
 */
const { schedule } = legacyRows.find(r => r.schedule.name === 'v3-edge-cases')!;

test.use({ expectedConsole: /not found in catalog, keeping original/ });

test('a schedule of courses no longer in the catalog still opens', async ({
  app,
  page,
}) => {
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
  }, schedule);

  await app.reload();
  // The notice naming the courses the catalog dropped.
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await page.click('#schedule-tab');
  await expect(page.locator('#schedule-page')).toBeVisible();
  await page.click('#degree-tab');
  await expect(page.locator('#degree-page')).toBeVisible();
});
