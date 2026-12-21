import { test, expect } from './fixtures';

/**
 * An over-enrolled section arrives with a negative seatsAvailable (QA saw
 * AB1531 A01 at -1 of 20). The course description must call it full rather
 * than print "Seats: -1/20 available". The arithmetic of the other counts is
 * in seatStatus.test.ts and seatsLabel.test.ts; this is the rendering, which
 * is where the "-1 seats" bug was.
 */
test('an over-enrolled section reads as full, with the meter filled', async ({
  app,
  page,
}) => {
  await app.open();

  // Set a listed course's enrollment, whatever the live data says today,
  // before its description is first rendered.
  const courseId = await page.evaluate(() => {
    const el = document.querySelector('[data-course-item]');
    const id = el?.getAttribute('data-course-id');
    if (!id) throw new Error('No course is listed');
    const course = window.services.courseDataService
      .getAllDepartments()
      .flatMap(d => d.courses)
      .find(c => c.id === id);
    if (!course) throw new Error(`No course ${id}`);
    const sections = [
      ...(course.lectures ?? []).flatMap(l => [
        l.section,
        ...l.compatibleDiscussions,
        ...l.compatibleLabs,
      ]),
      ...(course.standaloneLabs ?? []),
    ];
    for (const s of sections) {
      s.seats = 20;
      s.seatsAvailable = -1;
    }
    return id;
  });

  await page.click(`[data-course-item][data-course-id="${courseId}"]`);
  const meter = page
    .locator('#course-description')
    .getByRole('meter', { name: 'Seats taken' })
    .first();
  await expect(meter).toHaveJSProperty('max', 20);
  await expect(meter).toHaveJSProperty('value', 20);
  await expect(meter).toHaveAttribute('data-full', 'true');
  const summary = meter.locator('..');
  await expect(summary).toContainText('Full');
  await expect(summary).toContainText('21 / 20 enrolled');
  expect(
    await meter.evaluate(el => el.clientWidth / el.parentElement!.clientWidth),
  ).toBeGreaterThan(0.98);
});

test('an interest list is not called full in the course details', async ({
  app,
  page,
}) => {
  await app.open();
  const row = page.locator('[data-course-item]').first();
  await expect(row).toBeVisible();
  const courseId = await page.evaluate(() => {
    const id = document
      .querySelector('[data-course-item]')!
      .getAttribute('data-course-id')!;
    const courses = window.services.courseDataService
      .getAllDepartments()
      .flatMap(d => d.courses);
    const lecture = courses.find(c => c.id === id)?.lectures?.[0];
    if (!lecture) throw new Error(`${id} has no lecture`);
    Object.assign(lecture.section, {
      isInterestList: true,
      seats: 0,
      seatsAvailable: 0,
    });
    return id;
  });
  await page.click(`[data-course-item][data-course-id="${courseId}"]`);
  const details = page.locator('#course-description');
  await details.getByRole('tab', { name: 'Interest Lists' }).click();
  await expect(
    details.getByText('Interest list', { exact: true }),
  ).toBeVisible();
  await expect(details.getByText(/Full/)).toHaveCount(0);
});
