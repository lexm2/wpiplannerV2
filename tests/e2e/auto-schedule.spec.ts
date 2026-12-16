import { test, expect, type App, type Page, type Locator } from './fixtures';
import type { ConflictCriteria } from '../../src/types/filters';
import {
  COMPONENT_KINDS,
  DayOfWeek,
  type Section,
  type SectionsByKind,
  type SimpleTime,
} from '../../src/types/types';
import { AcademicTerm, EventType } from '../../src/types/schedule';

/**
 * Auto-schedule flows that need the real app: the filter panel's toggles, the
 * intro modal, the generating overlay and the error banner.
 */

/** The conflict filter's stored criteria, or undefined if it is off. */
function conflictCriteria(page: Page): Promise<ConflictCriteria | undefined> {
  return page.evaluate(() =>
    window.services.filterService.getCriteria<ConflictCriteria>(
      'periodConflict',
    ),
  );
}

function weeklyEvent(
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

test('calendar-events toggle counts visible weekly events, reflects its state and turns off cleanly', async ({
  app,
  page,
}) => {
  await app.open();
  // One recurring event with the id format localEventService gives new
  // events, and two the toggle must not count: a hidden one and a one-time one.
  await app.setEvents([
    {
      ...weeklyEvent(
        '1',
        'Practice',
        [DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY],
        15,
        17,
        [AcademicTerm.A, AcademicTerm.B],
      ),
      id: 'local-1760000000000-abc123def',
    },
    {
      ...weeklyEvent('2', 'Hidden', [DayOfWeek.TUESDAY], 15, 17),
      visible: false,
    },
    {
      ...weeklyEvent('3', 'Once', [DayOfWeek.WEDNESDAY], 15, 17),
      eventType: EventType.ONE_TIME,
      date: '2026-11-10',
    },
  ]);

  await page.click('#filter-btn');
  await page.click('#more-filters-toggle');
  const toggle = page.getByLabel(
    'Hide sections that conflict with calendar events (1 event)',
  );
  await expect(toggle).not.toBeChecked();

  await toggle.click();
  await expect(toggle).toBeChecked();
  // The events are read live: no copy of their slots goes into the filter.
  expect(await conflictCriteria(page)).toMatchObject({
    avoidCalendarEvents: true,
    blockedSlots: [],
  });

  // A freshly rendered panel reads its state from the filter, not from the
  // checkbox's own memory of the last click.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-modal-type="filter-modal"]')).toHaveCount(0);
  await page.click('#filter-btn');
  await expect(toggle).toBeChecked();

  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(await conflictCriteria(page)).toBeUndefined();
});

test('the course list follows calendar events added and deleted while the toggle is on', async ({
  app,
  page,
}) => {
  await app.open();
  await app.setEvents([weeklyEvent('1', 'Practice', [DayOfWeek.MONDAY], 6, 7)]);
  await page.click('#filter-btn');
  await page.click('#more-filters-toggle');
  await page
    .getByLabel('Hide sections that conflict with calendar events (1 event)')
    .check();

  const preview = page.locator('.filter-preview span');
  const matching = async (): Promise<number> =>
    Number(((await preview.innerText()).match(/^(\d+) courses/) ?? [])[1]);
  const before = await matching();
  expect(before).toBeGreaterThan(0);

  // A job covering the whole working week hides what meets in it, with the
  // toggle left alone.
  await app.setEvents([
    weeklyEvent('1', 'Practice', [DayOfWeek.MONDAY], 6, 7),
    weeklyEvent(
      '2',
      'Co-op job',
      [
        DayOfWeek.MONDAY,
        DayOfWeek.TUESDAY,
        DayOfWeek.WEDNESDAY,
        DayOfWeek.THURSDAY,
        DayOfWeek.FRIDAY,
      ],
      8,
      17,
    ),
  ]);
  await expect.poll(matching).toBeLessThan(before);

  // Deleting both brings every course back, and the toggle stays in view so
  // it can be turned off: hidden, it would filter again on the next event.
  await app.setEvents([]);
  await expect.poll(matching).toBe(before);
  await expect(
    page.getByLabel(
      'Hide sections that conflict with calendar events (0 events)',
    ),
  ).toBeChecked();
});

/** Selects courses by code (no sections picked) and opens the schedule page. */
async function selectCourses(
  app: App,
  page: Page,
  codes: string[],
): Promise<void> {
  await app.select(codes);
  await page.click('#schedule-tab');
}

/** Intro -> filter modal -> Generate, then wait for the overlay to clear. */
async function generateFromIntro(page: Page): Promise<void> {
  await page.click(
    '[data-modal-type="auto-schedule-intro"] [data-action="next"]',
  );
  await page.click('#modal-primary-btn');
  await expect(page.locator('.schedule-generating-overlay')).toHaveCount(0, {
    timeout: 60_000,
  });
}

const COURSES = ['CS 2102', 'MA 1022', 'PH 1110', 'CH 1010'];

/** Section CRNs chosen in the active schedule, by course. */
function pickedCrns(page: Page): Promise<number> {
  return page.evaluate(
    kinds =>
      window.services.courseSelectionService
        .getSelectedCourses()
        .reduce(
          (n, sc) => n + kinds.filter(kind => sc.selected[kind]).length,
          0,
        ),
    COMPONENT_KINDS,
  );
}

test(
  'Restart with the intro defaults regenerates every course, and announces "N of M"',
  { tag: '@quick' },
  async ({ app, page }) => {
    await app.open();
    await selectCourses(app, page, COURSES);

    await page.click('#auto-schedule-btn');
    await generateFromIntro(page);
    await expect(page.locator('.error-banner')).toHaveCount(0);

    await page.getByRole('button', { name: 'Restart auto-schedule' }).click();
    await generateFromIntro(page);
    await expect(page.locator('.error-banner')).toHaveCount(0);

    // The results keep focus off the page body.
    const status = page.locator('.schedule-result-status');
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toHaveText(/^Schedule 1 of \d+$/);
    await expect(
      page.getByRole('button', { name: 'Next schedule' }),
    ).toBeFocused();
    await page.getByRole('button', { name: 'Next schedule' }).click();
    await expect(status).toHaveText(/^Schedule 2 of \d+$/);
    await expect(
      page.getByRole('button', { name: 'Restart auto-schedule' }),
    ).toBeVisible();
  },
);

test('one Undo after Generate returns to the schedule from before it', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, COURSES);
  await page.click('#auto-schedule-btn');
  await generateFromIntro(page);
  expect(await pickedCrns(page)).toBeGreaterThan(0);

  await page.evaluate(() => window.services.profileStateManager.undo());
  expect(await pickedCrns(page)).toBe(0);
  await page.evaluate(() => window.services.profileStateManager.redo());
  expect(await pickedCrns(page)).toBeGreaterThan(0);
});

test('no generated option overlaps the courses locked in the intro', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, COURSES);
  await page.click('#auto-schedule-btn');
  await generateFromIntro(page);

  // Lock everything but MA1022 to the sections just generated.
  await page.getByRole('button', { name: 'Restart auto-schedule' }).click();
  const intro = page.locator('[data-modal-type="auto-schedule-intro"]');
  for (const code of ['CS2102', 'PH1110', 'CH1010']) {
    await intro
      .locator('.as-course-card', {
        has: page.locator('.as-course-code', { hasText: code }),
      })
      .click();
  }
  await generateFromIntro(page);
  await expect(page.locator('.error-banner')).toHaveCount(0);

  const overlaps = await page.evaluate(kinds => {
    const quarters = (t: string): string[] =>
      t === 'F' ? ['A', 'B'] : t === 'S' ? ['C', 'D'] : [t];
    const minutes = (t: SimpleTime): number => t.hours * 60 + t.minutes;
    const sectionsOf = (combo: SectionsByKind): Section[] =>
      kinds.map(k => combo[k]).filter(s => s !== undefined);
    const clash = (a: Section, b: Section): boolean =>
      quarters(a.computedTerm).some(q =>
        quarters(b.computedTerm).includes(q),
      ) &&
      a.periods.some(p =>
        b.periods.some(
          r =>
            !p.isAsync &&
            !r.isAsync &&
            [...p.days].some(d => r.days.has(d)) &&
            minutes(p.startTime) < minutes(r.endTime) &&
            minutes(r.startTime) < minutes(p.endTime),
        ),
      );

    const services = window.services;
    const locked = services.courseSelectionService
      .getSelectedCourses()
      .filter(
        sc => `${sc.course.departmentAbbr}${sc.course.number}` !== 'MA1022',
      )
      .flatMap(sc => sectionsOf(sc.selected));
    const options = services.autoScheduleOrchestrator.getGeneratedSchedules();
    const found: string[] = [];
    options.forEach((option, i) => {
      for (const result of option) {
        for (const s of sectionsOf(result.combination)) {
          for (const l of locked.filter(l => clash(s, l))) {
            found.push(`option ${i}: ${s.number} vs ${l.number}`);
          }
        }
      }
    });
    return { count: options.length, found };
  }, COMPONENT_KINDS);
  expect(overlaps.count).toBeGreaterThan(0);
  expect(overlaps.found).toEqual([]);
});

test.describe('no usable section', () => {
  // The scheduler reports why it produced nothing; here that is the point.
  test.use({
    expectedConsole:
      /No valid candidates for CS2102|No schedule generated: no-candidates/,
  });

  test('a course with no usable section is named, on separate banner lines', async ({
    app,
    page,
  }) => {
    await app.open();
    await selectCourses(app, page, ['CS 2102']);
    // A term no section is offered in (CS2102 runs in B and D) leaves it
    // with nothing to pick.
    await page.evaluate(() =>
      window.services.filterService.addFilter('term', {
        terms: ['S'],
      }),
    );

    await page.click('#auto-schedule-btn');
    await generateFromIntro(page);

    const message = page.locator('.error-banner-text p').first();
    await expect(message).toContainText('CS2102');
    // innerText keeps the line breaks only if they are rendered.
    const text = await message.evaluate(el => (el as HTMLElement).innerText);
    expect(text).toMatch(/\n• /);
  });
});

test('the Auto-Schedule button is disabled while generating', async ({
  app,
  page,
}) => {
  // Hold each job back so the generating state lasts long enough to see.
  await page.addInitScript(() => {
    const RealWorker = window.Worker;
    window.Worker = class extends RealWorker {
      postMessage(message: unknown): void {
        setTimeout(() => super.postMessage(message), 1500);
      }
    };
  });
  await app.open();
  await selectCourses(app, page, COURSES);

  const button = page.locator('#auto-schedule-btn');
  await button.click();
  await page.click(
    '[data-modal-type="auto-schedule-intro"] [data-action="next"]',
  );
  await page.click('#modal-primary-btn');

  await expect(page.locator('.schedule-generating-overlay')).toBeVisible();
  await expect(button).toBeDisabled();

  await expect(page.locator('.schedule-generating-overlay')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Restart auto-schedule' }),
  ).toBeEnabled();
});

test('the intro offers a semester-only course its F term', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, ['AE 601']);
  await page.click('#auto-schedule-btn');

  const card = page
    .locator('[data-modal-type="auto-schedule-intro"] .as-course-card')
    .filter({ has: page.locator('.as-course-code', { hasText: 'AE601' }) });
  const fall = card.locator('[data-term-badge][data-term="F"]');
  await expect(fall).toHaveCount(1);
  await expect(fall).not.toHaveClass(/unavailable/);
  await expect(fall).toHaveClass(/selected/);

  // Its only term: deselecting it leaves the course out.
  await fall.click();
  await expect(fall).not.toHaveClass(/selected/);
  await expect(card).not.toHaveClass(/(^|\s)selected(\s|$)/);
});

/** The auto-schedule settings modal, reached through the intro's Next. */
async function openSettings(page: Page): Promise<void> {
  await page.click('#auto-schedule-btn');
  await page.click(
    '[data-modal-type="auto-schedule-intro"] [data-action="next"]',
  );
}

function rankingRow(page: Page, key: string) {
  return page.locator(`[data-ranking="${key}"]`);
}

/** Sets "Avoid classes before" to High at the given time through the UI. */
async function setEarlyClasses(page: Page, time: string): Promise<void> {
  const row = rankingRow(page, 'earlyClasses');
  await row.getByRole('radio', { name: 'High' }).check();
  await row.getByRole('combobox').selectOption(time);
}

test('a ranking row shows its options only while not Off, on the hourly class grid', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, ['CS 2102']);
  await openSettings(page);
  const row = rankingRow(page, 'earlyClasses');
  await expect(row.getByRole('combobox')).toHaveCount(0);

  await row.getByRole('radio', { name: 'Low' }).check();
  await expect(row.getByRole('combobox')).toHaveCount(1);

  await row.getByRole('radio', { name: 'Off' }).check();
  await expect(row.getByRole('combobox')).toHaveCount(0);

  // The time settings offer what the hourly class grid can give.
  const options = (row: Locator, index: number) =>
    row.getByRole('combobox').nth(index).locator('option').allTextContents();
  const gaps = rankingRow(page, 'gaps');
  expect(await options(gaps, 0)).toEqual([
    'Back to back',
    '1 free hour',
    '2 free hours',
  ]);
  expect(await options(gaps, 1)).toEqual([
    'Back to back',
    '1 free hour',
    '2 free hours',
    '3 free hours',
    '4 free hours',
  ]);

  const lunch = rankingRow(page, 'lunch');
  await lunch.getByRole('radio', { name: 'Low' }).check();
  expect(await options(lunch, 0)).toEqual(['1 hour', '2 hours']);
  const times = await lunch
    .getByRole('combobox')
    .nth(1)
    .locator('option')
    .evaluateAll(all => all.map(o => (o as HTMLOptionElement).value));
  expect(times.length).toBeGreaterThan(0);
  expect(times.every(t => t.endsWith(':00'))).toBe(true);
});

test('the filters in the settings stay folded until opened, then stay open', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, ['CS 2102']);
  await openSettings(page);
  const toggle = page.locator('#auto-schedule-filters-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#available-only-filter')).toHaveCount(0);

  await toggle.click();
  await page.check('#available-only-filter');
  await expect(toggle).toContainText('active');

  await page.keyboard.press('Escape');
  await page.click('#auto-schedule-btn');
  await page.click(
    '[data-modal-type="auto-schedule-intro"] [data-action="next"]',
  );
  await expect(page.locator('#available-only-filter')).toBeChecked();
});

test('ranking preferences persist across a reload', async ({ app, page }) => {
  await app.open();
  await selectCourses(app, page, ['CS 2102']);
  await openSettings(page);
  await setEarlyClasses(page, '10:00');

  const stored = () =>
    page.evaluate(
      () =>
        window.services.profileStateManager.getPreferences().autoSchedule
          ?.earlyClasses,
    );
  await expect.poll(stored).toEqual({ importance: 'high', before: '10:00' });

  await app.reload();
  await page.click('#schedule-tab');
  await openSettings(page);
  const row = rankingRow(page, 'earlyClasses');
  await expect(row.getByRole('radio', { name: 'High' })).toBeChecked();
  await expect(row.getByRole('combobox')).toHaveValue('10:00');
  // Reset appears once something differs from the defaults, and restores them.
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(row.getByRole('radio', { name: 'Off' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Reset' })).toHaveCount(0);
});

test('the early-classes preference picks the later lecture section', async ({
  app,
  page,
}) => {
  // HI2314 (term C) has one lecture at 9:00 and another at 10:00, no labs.
  await app.open();
  await selectCourses(app, page, ['HI 2314']);

  const lectureStart = () =>
    page.evaluate(() => {
      const lecture = window.services.courseSelectionService
        .getSelectedCourses()
        .find(c => `${c.course.departmentAbbr}${c.course.number}` === 'HI2314')
        ?.selected.lecture;
      if (!lecture) throw new Error('HI 2314 has no lecture picked');
      return Math.min(
        ...lecture.periods
          .filter(p => !p.isAsync)
          .map(p => p.startTime.hours * 60 + p.startTime.minutes),
      );
    });

  // Without a preference the first-listed (9:00) section wins.
  await page.click('#auto-schedule-btn');
  await generateFromIntro(page);
  expect(await lectureStart()).toBeLessThan(10 * 60);

  await page.getByRole('button', { name: 'Restart auto-schedule' }).click();
  await page.click(
    '[data-modal-type="auto-schedule-intro"] [data-action="next"]',
  );
  await setEarlyClasses(page, '10:00');
  await page.click('#modal-primary-btn');
  await expect(page.locator('.schedule-generating-overlay')).toHaveCount(0, {
    timeout: 60_000,
  });
  expect(await lectureStart()).toBeGreaterThanOrEqual(10 * 60);
});

const WEEK = [
  DayOfWeek.MONDAY,
  DayOfWeek.TUESDAY,
  DayOfWeek.WEDNESDAY,
  DayOfWeek.THURSDAY,
  DayOfWeek.FRIDAY,
];
// 8-5 leaves these two courses no section at all; 8-12 leaves some.
const WORKDAY = weeklyEvent('job', 'Co-op job', WEEK, 8, 17);
const MORNING = weeklyEvent('job', 'Co-op job', WEEK, 8, 12);

/** Start and end minutes of every meeting of the selected sections. */
async function selectedMeetings(page: Page): Promise<[number, number][]> {
  return page.evaluate(
    kinds =>
      window.services.courseSelectionService
        .getSelectedCourses()
        .flatMap(sc =>
          kinds.map(k => sc.selected[k]).filter(s => s !== undefined),
        )
        .flatMap(s => s.periods)
        .filter(p => !p.isAsync)
        .map(p => [
          p.startTime.hours * 60 + p.startTime.minutes,
          p.endTime.hours * 60 + p.endTime.minutes,
        ]),
    COMPONENT_KINDS,
  );
}

const inMorning = ([start, end]: [number, number]): boolean =>
  start < 12 * 60 && 8 * 60 < end;
const inWorkday = ([start, end]: [number, number]): boolean =>
  start < 17 * 60 && 8 * 60 < end;

test('Auto-Schedule keeps classes clear of calendar events by default', async ({
  app,
  page,
}) => {
  await app.open();
  await app.setEvents([MORNING]);
  await selectCourses(app, page, ['CS 2102', 'MA 1022']);
  await page.click('#auto-schedule-btn');
  await page.click(
    '[data-modal-type="auto-schedule-intro"] [data-action="next"]',
  );
  // The setting sits in the settings' folded Filters section.
  await page.click('#auto-schedule-filters-toggle');
  const keepClear = page.getByLabel(
    'Keep classes clear of my calendar events (1 event)',
  );
  await expect(keepClear).toBeChecked();
  await page.click('#modal-primary-btn');
  await expect(page.locator('.schedule-generating-overlay')).toHaveCount(0, {
    timeout: 60_000,
  });

  const meetings = await selectedMeetings(page);
  expect(meetings.length).toBeGreaterThan(0);
  expect(meetings.filter(inMorning)).toEqual([]);
});

test('opting out of the calendar lets Auto-Schedule use the time', async ({
  app,
  page,
}) => {
  await app.open();
  await app.setEvents([WORKDAY]);
  await selectCourses(app, page, ['CS 2102', 'MA 1022']);
  await openSettings(page);
  await page.click('#auto-schedule-filters-toggle');
  await page
    .getByLabel('Keep classes clear of my calendar events (1 event)')
    .uncheck();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.services.profileStateManager.getPreferences()
            .avoidCalendarEvents,
      ),
    )
    .toBe(false);
  await page.click('#modal-primary-btn');
  await expect(page.locator('.schedule-generating-overlay')).toHaveCount(0, {
    timeout: 60_000,
  });

  const meetings = await selectedMeetings(page);
  expect(meetings.length).toBeGreaterThan(0);
  expect(meetings.some(inWorkday)).toBe(true);
});

test('a class over a calendar event shows a conflict on the grid', async ({
  app,
  page,
}) => {
  await app.open();
  await page.click('#schedule-tab');
  const hit = await page.evaluate(
    async ([fall, first]) => {
      const services = window.services;
      const course = services.courseDataService
        .getAllDepartments()
        .flatMap(d => d.courses)
        .find(
          c =>
            `${c.departmentAbbr}${c.number}` === 'CS2102' && c.lectures?.length,
        );
      const lecture = course?.lectures?.find(
        l => l.section.periods[0]?.days?.size && !l.section.periods[0].isAsync,
      )?.section;
      if (!course || !lecture) throw new Error('CS 2102 has no timed lecture');
      await services.courseSelectionService.selectCourse(course);
      await services.courseSelectionService.setSelectedSection(
        course,
        lecture.number,
      );
      const p = lecture.periods[0];
      const term = lecture.computedTerm === fall ? first : lecture.computedTerm;
      return {
        term,
        day: [...p.days][0],
        start: p.startTime.hours,
        end: p.endTime.hours + 1,
      };
    },
    [AcademicTerm.F, AcademicTerm.A] as const,
  );
  await app.setEvents([
    weeklyEvent('clash', 'Work Shift', [hit.day], hit.start, hit.end, [
      hit.term,
    ]),
  ]);
  await expect(
    page.locator(`.term-graph[data-term="${hit.term}"] .conflict-overlay`),
  ).not.toHaveCount(0);
  await expect(
    page
      .locator(`.term-graph[data-term="${hit.term}"] .conflict-overlay`)
      .first(),
  ).toHaveAttribute('data-conflicts-with', /CS2102 \w+, Work Shift/);
  await expect(
    page.locator(`.term-graph[data-term="${hit.term}"] .term-conflict-warning`),
  ).toBeVisible();
});

/** Holds each worker job back so a run can be interrupted. */
async function delayWorker(page: Page, ms: number): Promise<void> {
  await page.addInitScript(delay => {
    const RealWorker = window.Worker;
    window.Worker = class extends RealWorker {
      postMessage(message: unknown): void {
        setTimeout(() => super.postMessage(message), delay);
      }
    };
  }, ms);
}

test('a run finished after switching schedules is discarded', async ({
  app,
  page,
}) => {
  await delayWorker(page, 1500);
  await app.open();
  await selectCourses(app, page, COURSES);
  await page.click('#auto-schedule-btn');
  await page.click(
    '[data-modal-type="auto-schedule-intro"] [data-action="next"]',
  );
  await page.click('#modal-primary-btn');
  await expect(page.locator('.schedule-generating-overlay')).toBeVisible();

  const otherId = await page.evaluate(() => {
    const psm = window.services.profileStateManager;
    const other = psm.createSchedule('Other');
    psm.setActiveSchedule(other.id);
    return other.id;
  });
  await expect(page.locator('.schedule-generating-overlay')).toHaveCount(0, {
    timeout: 30_000,
  });

  await expect(page.locator('.error-banner')).toContainText('discarded');
  expect(await pickedCrns(page)).toBe(0);
  const active = await page.evaluate(
    () => window.services.profileStateManager.getActiveSchedule()?.id,
  );
  expect(active).toBe(otherId);
  await expect(page.locator('#auto-schedule-btn')).toBeVisible();
});

test('the folded Filters badge counts only what Auto-Schedule honours', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, COURSES);
  await page.evaluate(() => {
    const f = window.services.filterService;
    f.addFilter('courseLevel', { min: 4, max: 4 });
    f.addFilter('periodConflict', {
      avoidConflicts: false,
      blockedSlots: [],
      semesterSpansQuarters: true,
    });
  });
  await openSettings(page);
  const toggle = page.locator('#auto-schedule-filters-toggle');
  await expect(toggle).not.toContainText('active');
  // The course-list-only filters are not offered here at all.
  await expect(page.locator('#modal-primary-btn')).toBeVisible();
  await expect(page.getByText('Course Level')).toHaveCount(0);
  await expect(page.getByText('Credit Hours')).toHaveCount(0);
  await expect(page.locator('.filter-preview')).not.toContainText('0 sections');
});

test('opting out of keeping clear of events shows in the folded badge and Clear All undoes it', async ({
  app,
  page,
}) => {
  await app.open();
  await selectCourses(app, page, ['CS 2102']);
  await app.setEvents([weeklyEvent('1', 'Work', [DayOfWeek.MONDAY], 9, 11)]);
  await openSettings(page);
  const toggle = page.locator('#auto-schedule-filters-toggle');
  await toggle.click();
  await page.uncheck('#keep-clear-of-events');
  await toggle.click();
  await expect(toggle).toContainText('1 active');

  await page.getByRole('button', { name: 'Clear All' }).click();
  await expect(toggle).not.toContainText('active');
  await toggle.click();
  await expect(page.locator('#keep-clear-of-events')).toBeChecked();
});
