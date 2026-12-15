import { test, expect, type Page } from './fixtures';
import { fileURLToPath } from 'node:url';

/**
 * The Degree page as the student's tracking sheet: the import fills the
 * sheet's slots from Workday, schedule courses wait in To place until the
 * student puts them somewhere, and every move survives a reload.
 *
 * The fixture's major is Computer Science and its first WPI term is Fall 2025,
 * so it opens the class of 2029 sheet, where CS 1102 lands in slot 16 ("Any
 * CS") and CS 3013 in slot 22 (SYSTEMS).
 */

const fixture = fileURLToPath(
  new URL('../fixtures/academic-progress-sample.xlsx', import.meta.url),
);

test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  // Skip the first-visit welcome tutorial so it doesn't overlay the flow.
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
});

async function loadApp(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(
    () =>
      (window as any).services?.courseDataService?.getAllDepartments()?.length >
      0,
    undefined,
    { timeout: 30000 },
  );
}

/** Put courses in the active schedule, by code. */
async function schedule(page: Page, codes: string[]): Promise<void> {
  await page.evaluate(async picks => {
    const s = (window as any).services;
    await s.scheduleManagementService.initialize();
    for (const code of picks) {
      const [dept, num] = code.split(' ');
      const course = s.courseDataService
        .getAllDepartments()
        .find((d: any) => d.abbreviation === dept)
        .courses.find((c: any) => c.number === num);
      await s.courseSelectionService.selectCourse(course);
    }
  }, codes);
}

/**
 * DegreeImport opens the `degree-import-warning` advisory after every
 * successful import, and its backdrop swallows pointer events.
 */
async function importFixture(page: Page): Promise<void> {
  await page.setInputFiles('#degree-import-file', fixture);
  const warning = page.locator('[data-modal-type="degree-import-warning"]');
  await warning.getByRole('button', { name: 'Got it' }).click();
  await warning.waitFor({ state: 'detached' });
  await expect(page.locator('.sheet-title')).toContainText('COMPUTER SCIENCE');
}

async function setup(page: Page, codes: string[] = []): Promise<void> {
  await loadApp(page);
  await schedule(page, codes);
  await page.click('#degree-tab');
  await importFixture(page);
}

const slot = (page: Page, key: string) =>
  page.locator(`.sheet-slot[data-slot-key="${key}"]`);
const slotCode = (page: Page, key: string) =>
  slot(page, key).locator('.course-tile-code');
const railTile = (page: Page, code: string) =>
  page.locator('.degree-rail .course-tile', {
    has: page.locator('.course-tile-code', { hasText: code }),
  });
const railCount = (page: Page) => page.locator('.degree-rail-count');

/** Drag with the mouse from one element to another, both scrolled into view. */
async function drag(
  page: Page,
  from: ReturnType<Page['locator']>,
  to: ReturnType<Page['locator']>,
): Promise<void> {
  await to.scrollIntoViewIfNeeded();
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, {
    steps: 3,
  });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
}

test('imports a record onto its tracking sheet and keeps it across a reload', async ({
  page,
}) => {
  await setup(page);
  await expect(page.locator('.sheet-meta')).toContainText('Class of 2029');
  await expect(slotCode(page, '16')).toHaveText('CS 1102');
  await expect(slotCode(page, '22')).toHaveText('CS 3013');
  // Workday counts these toward no requirement, so the sheet has no slot for
  // them; they wait in To place with that reason.
  await expect(
    page.locator('.degree-rail-group', { hasText: 'Not counted' }),
  ).toContainText('MA 1021');

  await page.reload();
  await page.click('#degree-tab');
  await expect(slotCode(page, '16')).toHaveText('CS 1102');
  await expect(slotCode(page, '22')).toHaveText('CS 3013');
});

test('leaves schedule courses in To place until the student places them', async ({
  page,
}) => {
  await setup(page, ['CS 3733', 'MA 2071']);
  await expect(railCount(page)).toHaveText('2');
  await expect(railTile(page, 'CS 3733')).toBeVisible();
  await expect(railTile(page, 'MA 2071')).toBeVisible();
  await expect(page.locator('.sheet-slot .course-tile-code')).toHaveText([
    'CS 1102',
    'CS 3013',
  ]);
});

test('drags a course into a slot, keeps it there, and drags it back', async ({
  page,
}) => {
  await setup(page, ['CS 3733']);
  await drag(
    page,
    railTile(page, 'CS 3733').locator('.course-tile-title'),
    slot(page, '17'),
  );
  await expect(slotCode(page, '17')).toHaveText('CS 3733');
  await expect(railCount(page)).toHaveText('0');

  await page.reload();
  await page.click('#degree-tab');
  await expect(slotCode(page, '17')).toHaveText('CS 3733');

  await drag(
    page,
    slot(page, '17').locator('.course-tile-title'),
    page.locator('.degree-rail'),
  );
  await expect(railTile(page, 'CS 3733')).toBeVisible();
  await expect(slot(page, '17').locator('.course-tile')).toHaveCount(0);
});

test('swaps two courses dropped onto each other, and flags a misfit', async ({
  page,
}) => {
  await setup(page, ['CS 3733']);
  await drag(
    page,
    railTile(page, 'CS 3733').locator('.course-tile-title'),
    slot(page, '17'),
  );
  await drag(
    page,
    slot(page, '17').locator('.course-tile-title'),
    slot(page, '22'),
  );
  await expect(slotCode(page, '22')).toHaveText('CS 3733');
  await expect(slotCode(page, '17')).toHaveText('CS 3013');
  // SYSTEMS takes a listed course, and CS 3733 isn't one.
  await expect(slot(page, '22').locator('.sheet-slot-warn')).toBeVisible();
  await expect(slot(page, '17').locator('.sheet-slot-warn')).toHaveCount(0);
});

test('places a course through the Place menu, keyboard only', async ({
  page,
}) => {
  await setup(page, ['MA 2071', 'CS 3733']);
  await expect(railCount(page)).toHaveText('2');

  await railTile(page, 'MA 2071').locator('.assign-menu-trigger').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.assign-menu-item').first()).toBeFocused();
  const maths = page.locator('.assign-menu-section', {
    hasText: 'MATHEMATICS',
  });
  // The menu says which sections have a slot the course fits.
  await expect(maths).toHaveClass(/fits/);
  while (!(await maths.evaluate(el => el === document.activeElement)))
    await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');

  // MA 2071 fits both "MA 1000 or higher" and "MA 2000 or higher", and takes
  // the 2000-level slot that only an advanced course can fill.
  await expect(slotCode(page, '38')).toHaveText('MA 2071');
  await expect(railCount(page)).toHaveText('1');
  await expect(
    page.locator('.degree-rail .assign-menu-trigger').first(),
  ).toBeFocused();
});

test('undo steps back through a placement before any schedule edit', async ({
  page,
}) => {
  await setup(page, ['CS 3733']);
  await drag(
    page,
    railTile(page, 'CS 3733').locator('.course-tile-title'),
    slot(page, '17'),
  );
  await expect(slotCode(page, '17')).toHaveText('CS 3733');

  // The placement is the last thing done, so it is what Undo takes back; the
  // course stays in the schedule.
  await page.click('#undo-btn');
  await expect(railTile(page, 'CS 3733')).toBeVisible();
  await expect(slot(page, '17').locator('.course-tile')).toHaveCount(0);

  await page.click('#redo-btn');
  await expect(slotCode(page, '17')).toHaveText('CS 3733');
});

test('cancels a course drag with Escape', async ({ page }) => {
  await setup(page, ['CS 3733']);
  const target = slot(page, '17');
  const tile = railTile(page, 'CS 3733').locator('.course-tile-title');
  await target.scrollIntoViewIfNeeded();
  const a = (await tile.boundingBox())!;
  const b = (await target.boundingBox())!;
  await page.mouse.move(a.x + 10, a.y + 5);
  await page.mouse.down();
  await page.mouse.move(a.x + 30, a.y + 30, { steps: 6 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
  await expect(target).toHaveClass(/drag-over/);

  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.course-tile.is-dragging')).toHaveCount(0);
  await expect(target.locator('.course-tile')).toHaveCount(0);
  await expect(railCount(page)).toHaveText('1');
});

test('clicking a course code opens its catalog entry on the classes page', async ({
  page,
}) => {
  page.on('dialog', d => d.dismiss());
  await setup(page, ['CS 3733']);
  await railTile(page, 'CS 3733').locator('.course-tile-code').click();
  await expect(page.locator('#planner-page')).toBeVisible();
  await expect(
    page.locator('#course-container [data-course-id][data-active]'),
  ).toBeVisible();
});

test('picks a sheet by hand with no record, then switches to Workday and back', async ({
  page,
}) => {
  await loadApp(page);
  await page.click('#degree-tab');
  const picker = page.locator('.sheet-picker');
  await picker.locator('select').first().selectOption('Computer Science');
  await picker.locator('select').last().selectOption('2030');
  await picker.locator('button[type="submit"]').click();
  await expect(page.locator('.sheet-title')).toContainText('COMPUTER SCIENCE');
  await expect(page.locator('.sheet-meta')).toContainText('Class of 2030');
  // Nothing is filled without a record, and the header offers the import.
  await expect(page.locator('.sheet-slot .course-tile')).toHaveCount(0);
  await expect(page.locator('.sheet-prompt')).toContainText('Import');

  // The chosen sheet outlives an import of a record that would pick another.
  await page.setInputFiles('#degree-reimport-file', fixture);
  const warning = page.locator('[data-modal-type="degree-import-warning"]');
  await warning.getByRole('button', { name: 'Got it' }).click();
  await warning.waitFor({ state: 'detached' });
  await expect(page.locator('.sheet-slot .course-tile').first()).toBeVisible();
  await expect(page.locator('.sheet-meta')).toContainText('Class of 2030');

  await page.locator('.sheet-change-btn').click();
  await page
    .getByRole('button', { name: 'Use my Workday requirements' })
    .click();
  await expect(page.locator('.sheet-badge')).toContainText('Workday');

  await page.locator('.sheet-change-btn').click();
  await page.getByRole('button', { name: 'Pick the sheet for me' }).click();
  await expect(page.locator('.sheet-meta')).toContainText('Class of 2029');
  await expect(page.locator('.sheet-badge')).toHaveCount(0);
});

test('Clear record empties the sheet but keeps what the student placed', async ({
  page,
}) => {
  await setup(page, ['CS 3733']);
  await drag(
    page,
    railTile(page, 'CS 3733').locator('.course-tile-title'),
    slot(page, '17'),
  );
  await page.click('#degree-summary-more-btn');
  await page.getByRole('menuitem', { name: 'Clear record' }).click();
  await page
    .locator('[data-modal-type="confirm"]')
    .getByRole('button', { name: 'Clear' })
    .click();
  await expect(page.locator('#degree-import-file')).toBeAttached();

  await importFixture(page);
  await expect(slotCode(page, '17')).toHaveText('CS 3733');
  await expect(slotCode(page, '16')).toHaveText('CS 1102');
});

test('folds long rules and the notes until asked for', async ({ page }) => {
  await setup(page);
  const hua = page.locator('.sheet-section', {
    hasText: 'HUMANITIES AND ARTS',
  });
  // A line a course is placed by stays; paragraphs of policy fold.
  await expect(
    page.locator('.sheet-section', { hasText: 'SOCIAL SCIENCE' }),
  ).toContainText('ECON, ENV, GOV');
  await expect(hua).not.toContainText('Students must complete');
  await expect(hua.locator('.sheet-heading').first()).toBeVisible();
  await hua.getByRole('button', { name: 'Show rules' }).click();
  await expect(hua).toContainText('Students must complete');
  await hua.getByRole('button', { name: 'Hide rules' }).click();
  await expect(hua).not.toContainText('Students must complete');

  // A section's note link opens the notes at that note.
  const notes = page.locator('#sheet-notes');
  await expect(page.locator('#sheet-note-3')).toBeHidden();
  await page
    .locator('.sheet-section', { hasText: 'MATHEMATICS' })
    .getByRole('link', { name: '3' })
    .click();
  await expect(notes).toHaveAttribute('open', '');
  await expect(page.locator('#sheet-note-3')).toBeFocused();
  await expect(page.locator('#sheet-note-3')).toBeInViewport();
});

test('keeps all pages mounted when switching to Degree', async ({ page }) => {
  await page.goto('/');
  await page.click('#degree-tab');
  await expect(page.locator('#planner-page')).toHaveCount(1);
  await expect(page.locator('#schedule-page')).toHaveCount(1);
  await expect(page.locator('#degree-page')).toBeVisible();
});

test('explains a file that is not an Excel workbook', async ({ page }) => {
  await page.goto('/');
  await page.click('#degree-tab');
  await page.setInputFiles('#degree-import-file', {
    name: 'notes.xlsx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('not a zip'),
  });
  await expect(page.locator('.degree-dropzone-error')).toContainText(
    'not a readable Excel',
  );
  await expect(page.locator('.degree-dropzone-error')).toContainText(
    'View My Academic Progress',
  );
});
