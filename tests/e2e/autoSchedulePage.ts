import { expect, type App, type Page } from './fixtures';
import { DayOfWeek } from '../../src/types/types';
import { AcademicTerm, EventType } from '../../src/types/schedule';

export function weeklyEvent(
  id: string,
  title: string,
  days: DayOfWeek[],
  start: number,
  end: number,
  terms = [AcademicTerm.A, AcademicTerm.B, AcademicTerm.C, AcademicTerm.D],
) {
  return {
    id: `local-${id}`,
    title,
    eventType: EventType.RECURRING,
    days,
    startTime: { hours: start, minutes: 0 },
    endTime: { hours: end, minutes: 0 },
    terms,
    visible: true,
    createdAt: 1,
    updatedAt: 1,
  };
}

/** Selects courses by code (no sections picked) and opens the schedule page. */
export async function selectCourses(
  app: App,
  page: Page,
  codes: string[],
): Promise<void> {
  await app.select(codes);
  await page.click('#schedule-tab');
}

/** Intro -> filter modal -> Generate, then wait for the overlay to clear. */
export async function generateFromIntro(page: Page): Promise<void> {
  await page.click(
    '[data-modal-type="auto-schedule-intro"] [data-action="next"]',
  );
  await page.click('#modal-primary-btn');
  await expect(page.locator('.schedule-generating-overlay')).toHaveCount(0, {
    timeout: 60_000,
  });
}

export const COURSES = ['CS 2102', 'MA 1022', 'PH 1110', 'CH 1010'];

/** The auto-schedule settings modal, reached through the intro's Next. */
export async function openSettings(page: Page): Promise<void> {
  await page.click('#auto-schedule-btn');
  await page.click(
    '[data-modal-type="auto-schedule-intro"] [data-action="next"]',
  );
}

export function rankingRow(page: Page, key: string) {
  return page.locator(`[data-ranking="${key}"]`);
}

/** Sets "Avoid classes before" to High at the given time through the UI. */
export async function setEarlyClasses(page: Page, time: string): Promise<void> {
  const row = rankingRow(page, 'earlyClasses');
  await row.getByRole('radio', { name: 'High' }).check();
  await row.getByRole('combobox').selectOption(time);
}
