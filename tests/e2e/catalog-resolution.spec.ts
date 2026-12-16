import { test, expect } from './fixtures';

/** A saved selection is re-pointed at the live catalog once it loads. */

test('a reloaded selection uses the live catalog objects', async ({
  app,
  page,
}) => {
  const warnings: string[] = [];
  page.on('console', m => {
    if (m.type() === 'warning') warnings.push(m.text());
  });

  await app.open();
  const courseId = await page.evaluate(async () => {
    const svc = window.services;
    const course = svc.courseDataService.getAllDepartments()[0]?.courses[0];
    const lecture = course?.lectures?.[0];
    if (!course || !lecture) throw new Error('The first course has no lecture');
    await svc.courseSelectionService.selectCourse(course);
    svc.profileStateManager.setSelectedSection(course, lecture.section.number);
    return course.id;
  });
  // Let the save land before reloading.
  await page.waitForTimeout(500);
  warnings.length = 0;

  await app.reload();
  await expect
    .poll(() =>
      page.evaluate(id => {
        const svc = window.services;
        const live = svc.courseDataService
          .getAllDepartments()
          .flatMap(d => d.courses)
          .find(c => c.id === id);
        const liveLecture = live?.lectures?.[0]?.section;
        if (!live || !liveLecture) throw new Error(`${id} left the catalog`);
        const sc = svc.courseSelectionService
          .getSelectedCourses()
          .find(s => s.course.id === id);
        return {
          course: sc?.course === live,
          section: sc?.selected.lecture === liveLecture,
        };
      }, courseId),
    )
    .toEqual({ course: true, section: true });

  expect(warnings.filter(w => w.includes('catalog'))).toEqual([]);
});
