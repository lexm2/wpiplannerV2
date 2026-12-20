import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { test, expect } from './fixtures';
import {
  BOX,
  PDF_JS_NOISE,
  UNPLACED,
  box,
  drag,
  dragOver,
  importRecord,
  listCount,
  openSheet,
  placed,
  sheetShown,
  tile,
} from './degreePage';

/**
 * The Degree page is WPI's own PDF with boxes over it: the import fills in the
 * Workday courses, the student puts the rest anywhere they like, and
 * everything survives a reload.
 */

test.use({
  viewport: { width: 1280, height: 800 },
  expectedConsole: PDF_JS_NOISE,
});

test('fills in the Workday courses, leaves the rest on the list, and keeps both', async ({
  app,
  page,
}) => {
  await openSheet(app, page, ['CS 3733', 'MA 2071']);
  const picker = page.locator('.sheet-picker .picker-trigger');
  await expect(picker.first()).toHaveText('Computer Science');
  await expect(picker.last()).toHaveText('2029');
  await expect(placed(page, BOX.anyCs)).toContainText('CS 1102');
  await expect(placed(page, BOX.systems)).toContainText('CS 3013');
  await expect(page.locator('.sheet-course')).toHaveCount(2);
  await expect(listCount(page)).toHaveText(String(UNPLACED + 2));
  await expect(tile(page, 'CS 3733')).toBeVisible();
  await expect(tile(page, 'MA 1021')).toBeVisible();

  await app.reload();
  await page.click('#degree-tab');
  await expect(placed(page, BOX.anyCs)).toContainText('CS 1102');
  await expect(placed(page, BOX.systems)).toContainText('CS 3013');
});

test('a box lies where WPI drew its line', async ({ app, page }) => {
  await openSheet(app, page);
  // Both measured in the page's own points: the overlay must not drift from
  // the drawing as it scales.
  const inPoints = async () => {
    const sheet = (await page.locator('.sheet-page').boundingBox())!;
    const canvas = (await page.locator('.sheet-picture canvas').boundingBox())!;
    const line = (await box(page, BOX.hua1).boundingBox())!;
    expect(Math.abs(canvas.width - sheet.width)).toBeLessThan(1);
    const pt = sheet.width / 612;
    return [(line.x - sheet.x) / pt, (line.y - sheet.y) / pt];
  };
  const before = await inPoints();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  const after = await inPoints();
  expect(Math.abs(after[0] - before[0])).toBeLessThan(0.5);
  expect(Math.abs(after[1] - before[1])).toBeLessThan(0.5);
});

test('autofill places the scheduled courses it is sure of, as one undo step', async ({
  app,
  page,
}) => {
  // CS 1004 does not count for the major, so it has no certain box.
  await openSheet(app, page, ['CS 3733', 'CS 4241', 'CS 1004']);
  const button = page.getByRole('button', { name: 'Autofill' });
  await button.click();
  await expect(placed(page, BOX.design)).toContainText('CS 3733');
  await expect(placed(page, BOX.cs4000)).toContainText('CS 4241');
  await expect(placed(page, BOX.anyCs)).toContainText('CS 1102');
  await expect(tile(page, 'CS 1004')).toBeVisible();
  const status = page.locator('.sheet-status-text');
  await expect(status).toHaveText(
    `Placed 2 courses, ${UNPLACED + 1} left for you to place.`,
  );

  await button.click();
  await expect(status).toContainText('No course on the list has one certain');

  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Control+z');
  await expect(tile(page, 'CS 3733')).toBeVisible();
  await expect(tile(page, 'CS 4241')).toBeVisible();
  await expect(placed(page, BOX.systems)).toContainText('CS 3013');
  await expect(status).toContainText('Drag a course');
});

test('drags a course into a box, keeps it there, and drags it back', async ({
  app,
  page,
}) => {
  await openSheet(app, page, ['CS 3733']);
  // Any course goes in any box: this one is nothing like a humanities course.
  await drag(page, tile(page, 'CS 3733'), box(page, BOX.hua1));
  await expect(placed(page, BOX.hua1)).toContainText('CS 3733');
  await expect(tile(page, 'CS 3733')).toHaveCount(0);
  await expect(listCount(page)).toHaveText(String(UNPLACED));

  await app.reload();
  await page.click('#degree-tab');
  await expect(placed(page, BOX.hua1)).toContainText('CS 3733');

  await drag(page, placed(page, BOX.hua1), page.locator('.degree-list'));
  await expect(tile(page, 'CS 3733')).toBeVisible();
  await expect(placed(page, BOX.hua1)).toHaveCount(0);
});

test('a drag can be called off, undone, and swapped with what it lands on', async ({
  app,
  page,
}) => {
  await openSheet(app, page, ['CS 3733']);
  // Escape cancels a drag.
  await dragOver(page, tile(page, 'CS 3733'), box(page, BOX.cs2000));
  await expect(page.locator('.sheet-target')).toBeVisible();
  await expect(page.locator('.course-ghost')).toHaveText('CS 3733');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.course-ghost')).toHaveCount(0);
  await expect(page.locator('.sheet-target')).toHaveCount(0);
  await expect(placed(page, BOX.cs2000)).toHaveCount(0);
  await expect(tile(page, 'CS 3733')).toBeVisible();

  // The placement is the last thing done, so it is what Undo takes back; the
  // course stays in the schedule.
  await drag(page, tile(page, 'CS 3733'), box(page, BOX.cs2000));
  await expect(placed(page, BOX.cs2000)).toContainText('CS 3733');
  await page.click('#undo-btn');
  await expect(tile(page, 'CS 3733')).toBeVisible();
  await expect(placed(page, BOX.cs2000)).toHaveCount(0);
  await page.click('#redo-btn');
  await expect(placed(page, BOX.cs2000)).toContainText('CS 3733');

  // Dropped onto another course, the two swap.
  await drag(page, placed(page, BOX.cs2000), box(page, BOX.systems));
  await expect(placed(page, BOX.systems)).toContainText('CS 3733');
  await expect(placed(page, BOX.cs2000)).toContainText('CS 3013');
});

test('a drag scrolls the sheet when it rests at an edge, not as it crosses', async ({
  app,
  page,
}) => {
  await openSheet(app, page, ['CS 3733']);
  const top = () =>
    page.locator('.sheet-pane').evaluate(pane => pane.scrollTop);
  const pane = (await page.locator('.sheet-pane').boundingBox())!;
  const from = (await tile(page, 'CS 3733').boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  const bottom = pane.y + pane.height - 10;
  await page.mouse.move(pane.x + 300, bottom, { steps: 4 });
  await page.mouse.move(pane.x + 300, pane.y + pane.height / 2, { steps: 4 });
  expect(await top()).toBe(0);

  await page.mouse.move(pane.x + 300, bottom, { steps: 4 });
  await expect.poll(top).toBeGreaterThan(100);
  await page.keyboard.press('Escape');
  await page.mouse.up();
});

test('clicks a course and then its box', async ({ app, page }) => {
  await openSheet(app, page, ['CS 3733']);
  const status = page.locator('.sheet-status');
  await tile(page, 'CS 3733').click();
  await expect(status).toContainText('CS 3733');
  await box(page, BOX.free).click();
  await expect(placed(page, BOX.free)).toContainText('CS 3733');

  // A course on the sheet is picked up the same way, and can come off it.
  await placed(page, BOX.free).click();
  await status.getByRole('button', { name: 'Take off sheet' }).click();
  await expect(tile(page, 'CS 3733')).toBeVisible();
  await expect(placed(page, BOX.free)).toHaveCount(0);
});

test('places, moves and removes a course with the keyboard', async ({
  app,
  page,
}) => {
  await openSheet(app, page, ['CS 3733']);
  await tile(page, 'CS 3733').focus();
  await page.keyboard.press('Enter');
  // Focus goes to the first free box that asks for such a course.
  await expect(box(page, BOX.design)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(box(page, BOX.socialImps)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(placed(page, BOX.socialImps)).toContainText('CS 3733');
  await expect(placed(page, BOX.socialImps)).toBeFocused();

  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(placed(page, BOX.design)).toContainText('CS 3733');

  await page.keyboard.press('Delete');
  await expect(placed(page, BOX.design)).toHaveCount(0);
  await expect(box(page, BOX.design)).toBeFocused();
  await expect(tile(page, 'CS 3733')).toBeVisible();

  await tile(page, 'CS 3733').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(tile(page, 'CS 3733')).toBeFocused();
  await expect(page.locator('.sheet-status.is-holding')).toHaveCount(0);
});

test('typing in the boxes is kept, and gives way to a course', async ({
  app,
  page,
}) => {
  await openSheet(app, page, ['CS 3733']);
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await name.fill('Gompei');
  await box(page, BOX.free).fill('Transfer credit');
  await name.focus();

  await app.reload();
  await page.click('#degree-tab');
  await expect(name).toHaveValue('Gompei');
  await expect(box(page, BOX.free)).toHaveValue('Transfer credit');

  await drag(page, tile(page, 'CS 3733'), box(page, BOX.free));
  await expect(placed(page, BOX.free)).toContainText('CS 3733');
});

test('downloads the sheet with everything on it', async ({ app, page }) => {
  await openSheet(app, page, ['CS 3733']);
  await drag(page, tile(page, 'CS 3733'), box(page, BOX.cs2000));
  await page
    .getByRole('textbox', { name: 'Name', exact: true })
    .fill('Gompei the Goat');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(
    'computer-science-2029-tracking-sheet.pdf',
  );
  const bytes = await readFile(await download.path());
  const original = await readFile(
    'public/tracking-sheets/computer-science-2029.pdf',
  );
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  expect(bytes.equals(original)).toBe(false);
});

test('the course import chevron follows keyboard expansion', async ({
  app,
  page,
}) => {
  await app.open();
  await app.select(['CS 3733']);
  await page.click('#degree-tab');
  await sheetShown(page);
  const summary = page.locator('.degree-import-help summary');
  const icon = summary.locator('[aria-hidden="true"]');
  const choose = page.getByRole('button', { name: 'Choose the file' });
  await expect(icon.locator('svg')).toBeVisible();
  await expect(summary).toHaveCSS('list-style-type', 'none');
  await summary.press('Enter');
  await expect(choose).toBeVisible();
  const workday = page.getByRole('link', { name: 'View My Academic Progress' });
  await expect(workday).toHaveAttribute(
    'href',
    'https://wd5.myworkday.com/wpi/d/task/2998$43459.htmld',
  );
  await expect(workday).toHaveAttribute('target', '_blank');
  await expect(icon).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)');
  await summary.press('Space');
  await expect(choose).toBeHidden();
  await expect(icon).toHaveCSS('transform', 'none');
});

test('shows a sheet without an import, and follows the record after one', async ({
  app,
  page,
}) => {
  await app.open();
  await app.select(['CS 3733']);
  await page.click('#degree-tab');
  await sheetShown(page);
  const picker = page.locator('.sheet-picker .picker-trigger');
  await expect(picker.first()).toHaveText('Computer Science');
  await drag(page, tile(page, 'CS 3733'), box(page, BOX.free));
  await expect(placed(page, BOX.free)).toContainText('CS 3733');
  // Still there after a reload, though no sheet was ever chosen.
  await app.reload();
  await page.click('#degree-tab');
  await expect(placed(page, BOX.free)).toContainText('CS 3733');

  await importRecord(page);
  await expect(picker.last()).toHaveText('2029');
  await expect(placed(page, BOX.anyCs)).toContainText('CS 1102');
});

test('picks a sheet by hand, and a first import replaces it', async ({
  app,
  page,
}) => {
  await app.open();
  await app.select(['CS 3733']);
  await page.click('#degree-tab');
  const picker = page.locator('.sheet-picker .picker-trigger');
  await picker.first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Computer Science', exact: true })
    .click();
  await sheetShown(page);
  await picker.last().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '2030', exact: true })
    .click();
  await expect(picker.last()).toHaveText('2030');
  await sheetShown(page);
  // Nothing is filled in without a record; the schedule waits on the list.
  await expect(page.locator('.sheet-course')).toHaveCount(0);
  await expect(tile(page, 'CS 3733')).toBeVisible();

  await importRecord(page);
  await expect(page.locator('.sheet-course').first()).toBeVisible();
  await expect(picker.last()).toHaveText('2029');
});

test('switching sheets quickly ends on the last one', async ({ app, page }) => {
  await openSheet(app, page);
  const year = page.locator('.sheet-picker .picker-trigger').last();
  for (const y of ['2027', '2028', '2030', '2026', '2029']) {
    await year.click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: y, exact: true })
      .click();
  }
  await sheetShown(page);
  await expect(year).toHaveText('2029');
  await expect(page.locator('.sheet-failed')).toHaveCount(0);
  await expect(page.locator('.sheet-picture canvas')).toHaveCount(1);
});

test('undoing all changes puts the Workday courses back, and clearing the record keeps what the student placed', async ({
  app,
  page,
}) => {
  await openSheet(app, page, ['CS 3733']);
  await drag(page, tile(page, 'CS 3733'), box(page, BOX.systems));
  await page.click('#degree-more-btn');
  await page.getByRole('menuitem', { name: 'Undo all my changes' }).click();
  await expect(placed(page, BOX.systems)).toContainText('CS 3013');
  await expect(tile(page, 'CS 3733')).toBeVisible();

  await drag(page, tile(page, 'CS 3733'), box(page, BOX.cs2000));
  await page.click('#degree-more-btn');
  await page.getByRole('menuitem', { name: 'Clear Workday record' }).click();
  await page
    .locator('[data-modal-type="confirm"]')
    .getByRole('button', { name: 'Clear' })
    .click();
  // The sheet stays, with only what the student put on it.
  await expect(page.locator('.sheet-course')).toHaveCount(1);
  await expect(placed(page, BOX.cs2000)).toContainText('CS 3733');

  await importRecord(page);
  await expect(placed(page, BOX.cs2000)).toContainText('CS 3733');
  await expect(placed(page, BOX.anyCs)).toContainText('CS 1102');
});

test('explains a file that is not an Excel workbook', async ({ app, page }) => {
  await app.open();
  await page.click('#degree-tab');
  // The other pages stay mounted behind it.
  await expect(page.locator('#planner-page')).toHaveCount(1);
  await expect(page.locator('#schedule-page')).toHaveCount(1);
  await expect(page.locator('#degree-page')).toBeVisible();
  await page.setInputFiles('#degree-import-file', {
    name: 'notes.xlsx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('not a zip'),
  });
  const error = page.locator('.sheet-bar .degree-error');
  await expect(error).toContainText('not a readable Excel');
  await expect(error).toContainText('View My Academic Progress');
});

test.describe('when the PDF does not load', () => {
  test.use({ expectedConsole: /state_proxy|tracking sheet|500/ });

  test('offers to try again, and the boxes still work', async ({
    app,
    page,
  }) => {
    let broken = true;
    await page.route('**/computer-science-2029.pdf*', route =>
      broken ? route.fulfill({ status: 500 }) : route.continue(),
    );
    await app.open();
    await page.click('#degree-tab');
    await page.setInputFiles(
      '#degree-import-file',
      'tests/fixtures/academic-progress-sample.xlsx',
    );
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(page.locator('.sheet-failed')).toBeVisible();
    await expect(placed(page, BOX.anyCs)).toContainText('CS 1102');

    broken = false;
    await page
      .locator('.sheet-failed')
      .getByRole('button', { name: 'Try again' })
      .click();
    await sheetShown(page);
    await expect(page.locator('.sheet-failed')).toHaveCount(0);
  });
});
