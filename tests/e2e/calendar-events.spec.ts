import { readFileSync } from 'node:fs';
import { test, expect, type Page } from './fixtures';
import { DayOfWeek } from '../../src/types/types';
import { dragFiles } from './interactions';
import {
  AcademicTerm,
  EventType,
  type LocalCalendarEvent,
} from '../../src/types/schedule';

/**
 * The Calendar Events manager: listing, editing, deleting (one and many) the
 * schedule's events, opening Edit from a grid block, and its empty state.
 */

const FIXTURE = 'tests/fixtures/ics/weekly-sample.ics';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-04T12:00:00'));
});

async function openSchedule(page: Page): Promise<void> {
  await page.click('#schedule-tab');
  await expect(page.locator('.schedule-main')).toBeVisible();
}

const t = (hours: number, minutes = 0) => ({ hours, minutes });
const base = (id: string, title: string) => ({
  id,
  title,
  visible: true,
  createdAt: 1000,
  updatedAt: 1000,
});

/** Four events: three recurring, one one-time. */
const EVENTS: LocalCalendarEvent[] = [
  {
    ...base('ev-work', 'Work Shift'),
    eventType: EventType.RECURRING,
    days: [DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY],
    terms: [AcademicTerm.A, AcademicTerm.B],
    startTime: t(9),
    endTime: t(11),
  },
  {
    ...base('ev-work-2', 'Work Shift'),
    description: 'Gordon Library',
    eventType: EventType.RECURRING,
    days: [DayOfWeek.TUESDAY, DayOfWeek.THURSDAY],
    terms: [AcademicTerm.C],
    startTime: t(13),
    endTime: t(15),
  },
  {
    ...base('ev-standup', 'Standup'),
    eventType: EventType.RECURRING,
    days: [DayOfWeek.MONDAY],
    terms: [AcademicTerm.A, AcademicTerm.B, AcademicTerm.C, AcademicTerm.D],
    startTime: t(8),
    endTime: t(8, 30),
  },
  {
    ...base('ev-dentist', 'Dentist'),
    eventType: EventType.ONE_TIME,
    date: '2026-11-11',
    startTime: t(14),
    endTime: t(15),
  },
];

const manager = (page: Page) =>
  page.locator('[data-modal-type="calendar-events"]');
const editor = (page: Page) => page.locator('[data-modal-type="local-event"]');
const confirm = (page: Page) => page.locator('[data-modal-type="confirm"]');
const eventRows = (page: Page) => manager(page).locator('[data-event-row]');
const blocks = (page: Page, term: string) =>
  page.locator(`[data-term="${term}"] .external-event-block`);

async function openManager(page: Page): Promise<void> {
  await page.click('#calendar-events-btn');
  await expect(manager(page)).toBeVisible();
}

async function savedEvent(page: Page, id: string) {
  return page.evaluate(
    eventId =>
      window.services.profileStateManager
        .getActiveSchedule()
        ?.localEvents?.find(e => e.id === eventId),
    id,
  );
}

test('lists recurring events first, then one-time ones, with edit actions', async ({
  app,
  page,
}) => {
  await app.open();
  await openSchedule(page);
  await app.setEvents(EVENTS);
  await openManager(page);

  await expect(eventRows(page)).toHaveCount(4);
  // Recurring by title then start time, one-time last.
  expect(
    await eventRows(page).evaluateAll(els =>
      els.map(el => el.getAttribute('data-title')),
    ),
  ).toEqual(['Standup', 'Work Shift', 'Work Shift', 'Dentist']);

  const standup = eventRows(page).nth(0);
  await expect(standup).toContainText('Mon');
  await expect(standup).toContainText('8:00-8:30 AM');
  await expect(standup.locator('[data-term-badge]')).toHaveText([
    'A',
    'B',
    'C',
    'D',
  ]);

  const work = eventRows(page).nth(1);
  await expect(work).toContainText('Mon, Wed');
  await expect(work).toContainText('9:00-11:00 AM');
  await expect(work.locator('[data-term-badge]')).toHaveText(['A', 'B']);
  await expect(eventRows(page).nth(2)).toContainText('Gordon Library');
  await expect(eventRows(page).nth(2)).toContainText('Tue, Thu');

  const dentist = eventRows(page).nth(3);
  await expect(dentist).toContainText('One-time');
  await expect(dentist).toContainText('Wed, Nov 11, 2026');
  await expect(dentist).toContainText('2:00-3:00 PM');
  await expect(dentist).toContainText('Not drawn on the weekly grids');
  await expect(dentist.locator('[data-term-badge]')).toHaveCount(0);
  await expect(dentist.getByRole('button', { name: /^Edit/ })).toBeVisible();

  // The one-time event is deletable from here.
  await dentist.getByRole('checkbox').check();
  await manager(page)
    .getByRole('button', { name: 'Delete selected (1)' })
    .click();
  await expect(confirm(page)).toContainText('"Dentist"');
  await confirm(page).getByRole('button', { name: 'Delete' }).click();
  await expect(eventRows(page)).toHaveCount(3);
});

test('editing an event rejects a blank time, keeps its id and moves its block', async ({
  app,
  page,
}) => {
  await app.open();
  await openSchedule(page);
  await app.setEvents(EVENTS);
  const block = page
    .locator('[data-term="A"] .external-event-block[data-event-id="ev-work"]')
    .first();
  const before = await block.boundingBox();

  await openManager(page);
  await eventRows(page).nth(1).getByRole('button', { name: /^Edit/ }).click();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).locator('#event-title')).toHaveValue('Work Shift');

  // A blank start or end time is rejected, not saved as midnight.
  await editor(page).locator('#event-start').fill('');
  await editor(page).getByRole('button', { name: 'Save Changes' }).click();
  await expect(editor(page)).toContainText('Enter a start time');
  await editor(page).locator('#event-start').fill('09:00');
  await editor(page).locator('#event-end').fill('');
  await editor(page).getByRole('button', { name: 'Save Changes' }).click();
  await expect(editor(page)).toContainText('Enter an end time');
  const unsaved = await savedEvent(page, 'ev-work');
  expect(unsaved?.startTime).toEqual(t(9));
  expect(unsaved?.endTime).toEqual(t(11));

  await editor(page).locator('#event-end').fill('13:00');
  await editor(page).getByRole('button', { name: 'Save Changes' }).click();
  await expect(editor(page)).toHaveCount(0);

  // Back on the list, which shows the new time.
  await expect(eventRows(page).nth(1)).toContainText('9:00 AM-1:00 PM');
  const saved = await savedEvent(page, 'ev-work');
  expect(saved?.createdAt).toBe(1000);
  expect(saved?.updatedAt).toBeGreaterThan(1000);
  expect(saved?.endTime).toEqual(t(13));
  await page.keyboard.press('Escape');
  await expect(manager(page)).toHaveCount(0);

  const after = await block.boundingBox();
  expect(after!.height).toBeGreaterThan(before!.height);
});

test.describe('with real motion', () => {
  // Focus has to land in the manager as the editor and dialog close.
  test.use({ motion: 'full' });

  test('Delete event in Edit names what it removes and closes both modals', async ({
    app,
    page,
  }) => {
    await app.open();
    await openSchedule(page);
    await app.setEvents(EVENTS);
    await openManager(page);
    await eventRows(page).nth(0).getByRole('button', { name: /^Edit/ }).click();
    await editor(page).getByRole('button', { name: 'Delete event' }).click();
    await expect(confirm(page)).toContainText(
      'Delete "Standup" (Mon 8:00–8:30 AM · A, B, C, D)?',
    );
    await confirm(page).getByRole('button', { name: 'Delete' }).click();
    await expect(confirm(page)).toHaveCount(0);
    await expect(editor(page)).toHaveCount(0);
    await expect(eventRows(page)).toHaveCount(3);
    expect(await savedEvent(page, 'ev-standup')).toBeUndefined();
    // The row that opened Edit is gone; focus stays in the manager, not on the
    // page behind it.
    expect(
      await manager(page).evaluate(el => el.contains(document.activeElement)),
    ).toBe(true);
  });
});

test('bulk delete is one undo step', async ({ app, page }) => {
  await app.open();
  await openSchedule(page);
  await app.setEvents(EVENTS);
  await openManager(page);

  const bulk = manager(page).getByRole('button', { name: /^Delete selected/ });
  await expect(bulk).toBeDisabled();
  await manager(page)
    .getByLabel(/events$/)
    .check();
  await expect(bulk).toHaveText('Delete selected (4)');
  await bulk.click();
  await expect(confirm(page)).toContainText('Delete 4 events?');
  await confirm(page).getByRole('button', { name: 'Delete' }).click();
  await expect(manager(page).locator('[data-empty]')).toBeVisible();
  // Focus moves once the confirm has finished closing.
  await expect
    .poll(() =>
      manager(page).evaluate(el => el.contains(document.activeElement)),
    )
    .toBe(true);
  await page.keyboard.press('Escape');
  await expect(manager(page)).toHaveCount(0);
  await expect(page.locator('.external-event-block')).toHaveCount(0);

  await page.click('#undo-btn');
  await expect(blocks(page, 'A')).toHaveCount(3);
  await openManager(page);
  await expect(eventRows(page)).toHaveCount(4);
});

test('clicking an event block on the grid opens Edit', async ({
  app,
  page,
}) => {
  await app.open();
  await openSchedule(page);
  await app.setEvents(EVENTS);
  await page
    .locator('[data-term="C"] .external-event-block[data-event-id="ev-work-2"]')
    .first()
    .click();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).locator('#event-title')).toHaveValue('Work Shift');
  await expect(editor(page).locator('#event-start')).toHaveValue('13:00');
  await expect(
    editor(page).getByRole('button', { name: 'Delete event' }),
  ).toBeVisible();
  await expect(confirm(page)).toHaveCount(0);
});

test('with no events the manager explains why to add some', async ({
  app,
  page,
}) => {
  await app.open();
  await openSchedule(page);
  await openManager(page);
  const empty = manager(page).locator('[data-empty]');
  await expect(empty).toContainText('Auto-Schedule');
  await expect(
    manager(page).getByRole('button', { name: 'Add event' }),
  ).toBeVisible();

  // Add Event opens on top of the list; Escape peels it off again.
  await manager(page).getByRole('button', { name: 'Add event' }).click();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page)).toContainText('Add Event');
  await expect(editor(page).getByText('Import from calendar')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  await expect(manager(page)).toBeVisible();

  // Import opens on top, on its "choose a file" screen.
  await manager(page)
    .getByRole('button', { name: 'Import from calendar (.ics)' })
    .click();
  const imp = page.locator('[data-modal-type="ics-import"]');
  await expect(imp.getByText('Drop an .ics file here')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(imp).toHaveCount(0);
  await expect(manager(page)).toBeVisible();
});

test('a calendar file dropped on the manager opens the import', async ({
  app,
  page,
}) => {
  await app.open();
  await openSchedule(page);
  await openManager(page);
  const text = readFileSync(FIXTURE, 'utf8');
  const drag = await dragFiles(manager(page), [
    { name: 'notes.txt', content: 'junk', type: 'text/plain' },
    { name: 'weekly-sample.ics', content: text, type: 'text/calendar' },
  ]);
  await drag.over();
  await expect(
    manager(page).getByText('Drop to import calendar events'),
  ).toBeVisible();
  await drag.drop();
  const imp = page.locator('[data-modal-type="ics-import"]');
  // Several files: the .ics one is taken, not the first.
  await expect(
    imp.getByText(/Found 5 weekly events in weekly-sample.ics/),
  ).toBeVisible();
});

test('the manager fits a phone and its Calendar Events button lives in the drawer', async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await app.open();
  await openSchedule(page);
  await app.setEvents(EVENTS);
  await page.getByRole('button', { name: /^Courses/ }).click();
  await page.getByRole('button', { name: /Calendar Events/ }).click();
  await expect(manager(page)).toBeVisible();
  await expect(eventRows(page)).toHaveCount(4);
  const overflow = await manager(page)
    .locator('.modal-dialog')
    .evaluate(el => el.scrollWidth > el.clientWidth);
  expect(overflow).toBe(false);
  await expect(
    manager(page).getByRole('button', { name: 'Add event' }),
  ).toBeInViewport();
});

test('add event day pills show which days are selected', async ({
  app,
  page,
}) => {
  await app.open();
  await openSchedule(page);
  await page.click('#calendar-events-btn');
  await page
    .locator('[data-modal-type="calendar-events"]')
    .getByRole('button', { name: 'Add event' })
    .click();
  const modal = page.locator('[data-modal-type="local-event"]');
  await expect(modal).toBeVisible();

  const bg = (l: ReturnType<Page['locator']>) =>
    l.evaluate(el => getComputedStyle(el).backgroundColor);

  // The event type toggle has the same selected styling, and the same bug.
  const recurring = modal.getByRole('button', { name: 'Recurring' });
  const oneTime = modal.getByRole('button', { name: 'One-time' });
  expect(await bg(recurring)).not.toBe(await bg(oneTime));
  await expect(recurring).toHaveAttribute('aria-pressed', 'true');
  await expect(oneTime).toHaveAttribute('aria-pressed', 'false');

  // Monday is selected by default.
  const mon = modal.locator('button[title="Monday"]');
  const tue = modal.locator('button[title="Tuesday"]');
  expect(await bg(mon)).not.toBe(await bg(tue));
  await expect(mon).toHaveAttribute('aria-pressed', 'true');
  await expect(tue).toHaveAttribute('aria-pressed', 'false');

  await tue.click();
  await expect(tue).toHaveAttribute('aria-pressed', 'true');
  // Polled: the pill eases between its colours.
  await expect.poll(() => bg(tue)).toBe(await bg(mon));

  // Thursday reads "R", as on the course list, so the two pills are distinct.
  await expect(modal.locator('button[title="Thursday"]')).toHaveText('R');
  await expect(tue).toHaveText('T');

  // The last day can be deselected; saving then asks for one.
  await mon.click();
  await tue.click();
  await modal.locator('#event-title').fill('No days');
  await modal.getByRole('button', { name: 'Add Event' }).click();
  await expect(modal.getByText('Pick at least one day.')).toBeVisible();
});

test('adding an event suggests an end time and keeps manual choices across repeat modes', async ({
  app,
  page,
}) => {
  await app.open();
  await openSchedule(page);
  await openManager(page);
  await manager(page).getByRole('button', { name: 'Add event' }).click();
  const form = editor(page);
  const submit = form.getByRole('button', { name: 'Add Event' });
  await submit.click();
  await expect(form.locator('#event-title')).toBeFocused();
  await form.locator('#event-title').fill('Advising');
  const start = form.locator('#event-start');
  const end = form.locator('#event-end');
  await start.fill('13:15');
  await expect(end).toHaveValue('14:15');
  await end.fill('15:00');
  await start.fill('13:30');
  await expect(end).toHaveValue('15:00');
  await form.getByRole('button', { name: 'Thursday' }).click();
  const summary = form.getByRole('status');
  await expect(summary).toContainText('Mon, Thu');
  await expect(summary).toContainText('1h 30m');
  await form.getByRole('button', { name: 'One-time' }).click();
  await form.locator('#event-date').fill('2026-11-11');
  await expect(summary).toContainText('Wed, Nov 11, 2026');
  await form.getByRole('button', { name: 'Recurring' }).click();
  await expect(summary).toContainText('Mon, Thu');
  await form.getByRole('button', { name: 'One-time' }).click();
  await form.getByRole('button', { name: 'Add description' }).click();
  await expect(form.locator('#event-description')).toBeFocused();
  await form.locator('#event-description').fill('Office 302');
  await submit.click();
  await expect(form).toHaveCount(0);
  await expect(eventRows(page)).toContainText('Office 302');
  await expect(eventRows(page)).toContainText('Wed, Nov 11, 2026');
});
