import { test, expect } from './fixtures';

/**
 * An over-enrolled section arrives with a negative seatsAvailable (QA saw
 * AB1531 A01 at -1 of 20). The course description must call it full rather
 * than print "Seats: -1/20 available". One course per count, all on one page.
 */
test('the seat meter fills to what is taken at every count', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
  await page.goto('/');
  await page.waitForFunction(
    () =>
      (window as any).services?.courseDataService?.getAllDepartments()?.length >
      0,
    undefined,
    { timeout: 30000 },
  );

  for (const [index, available] of [-1, 0, 1, 5, 20].entries()) {
    // Set a listed course's enrollment, whatever the live data says today,
    // before its description is first rendered.
    const courseId = await page.evaluate(
      ([i, remaining]) => {
        const el = document.querySelectorAll('[data-course-item]')[i];
        const id = el.getAttribute('data-course-id')!;
        const course = (window as any).services.courseDataService
          .getAllDepartments()
          .flatMap((d: any) => d.courses)
          .find((c: any) => c.id === id);
        const sections = [
          ...(course.lectures ?? []).flatMap((l: any) => [
            l.section,
            ...l.compatibleDiscussions,
            ...l.compatibleLabs,
          ]),
          ...(course.standaloneLabs ?? []),
        ];
        for (const s of sections) {
          s.seats = 20;
          s.seatsAvailable = remaining;
        }
        return id;
      },
      [index, available],
    );

    await page.click(`[data-course-item][data-course-id="${courseId}"]`);
    const meter = page
      .locator('#course-description')
      .getByRole('meter', { name: 'Seats taken' })
      .first();
    const taken = 20 - Math.max(available, 0);
    await expect(meter).toHaveJSProperty('max', 20);
    await expect(meter).toHaveJSProperty('value', taken);
    await expect(meter).toHaveAttribute('data-full', String(available <= 0));
    const summary = meter.locator('..');
    await expect(summary).toContainText(
      available <= 0
        ? 'Full'
        : available === 1
          ? '1 seat open'
          : `${available} seats open`,
    );
    await expect(summary).toContainText(`${20 - available} / 20 enrolled`);
    expect(
      await meter.evaluate(
        el => el.clientWidth / el.parentElement!.clientWidth,
      ),
    ).toBeGreaterThan(0.98);
  }
});

test('an interest list is not called full in the course details', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
  await page.goto('/');
  const row = page.locator('[data-course-item]').first();
  await expect(row).toBeVisible({ timeout: 30000 });
  const courseId = await page.evaluate(() => {
    const id = document
      .querySelector('[data-course-item]')!
      .getAttribute('data-course-id')!;
    const courses = (window as any).services.courseDataService
      .getAllDepartments()
      .flatMap((d: any) => d.courses);
    const lecture = courses.find((c: any) => c.id === id && c.lectures?.length)
      .lectures[0];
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
