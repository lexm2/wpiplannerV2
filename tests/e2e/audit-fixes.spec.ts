import { test, expect, appModuleUrl, type Page } from './fixtures';

/**
 * Regression guards for defects fixed from a code surface audit.
 * Each of these bugs was invisible to tsc/svelte-check/unit tests, which is how
 * they survived; these assertions are the thing that keeps them fixed.
 */

function waitForCatalog(page: Page): Promise<unknown> {
  return page.waitForFunction(
    () =>
      (window as any).services?.courseDataService?.getAllDepartments()?.length >
      0,
    undefined,
    { timeout: 30000 },
  );
}

async function load(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCatalog(page);
}

/**
 * The one rule SidePanel exists to hold, checked on every panel the app renders:
 * a resizable panel is positioned, does not scroll itself, and carries exactly
 * one handle. A panel that scrolls drags its own handle out of view.
 */
test('every side panel keeps its handle out of the scrolling element', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('wpi_visited', '1'));
  await page.goto('/');
  await page.locator('.side-panel').first().waitFor();

  for (const pageId of ['planner', 'schedule']) {
    await page.click(`#${pageId}-tab`);
    const panels = await page.evaluate(pid => {
      const host = document.getElementById(`${pid}-page`)!;
      return [...host.querySelectorAll('.side-panel')].map(el => ({
        cls: el.className,
        overflowY: getComputedStyle(el).overflowY,
        position: getComputedStyle(el).position,
        handles: el.querySelectorAll('.resize-handle').length,
      }));
    }, pageId);

    expect(panels.length).toBeGreaterThan(0);
    for (const panel of panels) {
      expect(panel.position, panel.cls).toBe('relative');
      expect(panel.overflowY, panel.cls).toBe('hidden');
      expect(panel.handles, panel.cls).toBe(1);
    }
  }
});

test('professor links carry an underline affordance on every background', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.clear());
  await load(page);
  // Section badges (and their professor links) only render once a department
  // is selected and a course expanded.
  await page.locator('.department-item').first().click();
  await page.locator('[data-course-item]').first().click();
  await expect(page.locator('a.professor-link').first()).toBeVisible();

  const info = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('a.professor-link'));
    return links.slice(0, 5).map(el => {
      const cs = getComputedStyle(el);
      const badge = el.closest('[data-section-badge]');
      return {
        decoration: cs.textDecorationLine,
        color: cs.color,
        inBadge: !!badge,
        badgeColor: badge ? getComputedStyle(badge).color : null,
      };
    });
  });
  expect(info.length).toBeGreaterThan(0);
  for (const l of info) {
    expect(l.decoration).toContain('underline');
    // color: inherit => identical to the badge's own colour, so a full
    // badge (primary background) can never render primary-on-primary.
    if (l.inBadge) expect(l.color).toBe(l.badgeColor);
  }
});

// tutorial-student drags the box with a mouse; a finger needs this as well.
test('tutorial box header is set up for touch dragging', async ({ page }) => {
  // The first visit starts the welcome tutorial.
  await load(page);
  const header = page.locator('[data-tutorial-find]').locator('..');
  // Required, or touch pans the page instead of dragging the box.
  await expect(header).toHaveCSS('touch-action', 'none');
});

test('theme persists across reload with no flash (ProfileStateManager-backed adapter)', async ({
  page,
}) => {
  await load(page);
  await page.evaluate(() =>
    (window as any).services.themeManager.setTheme('wpi-light'),
  );
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem('wpi-planner-preferences')),
    )
    .toContain('wpi-light');

  // Reload WITHOUT clearing storage; the saved theme must be live immediately.
  await page.reload({ waitUntil: 'domcontentloaded' });
  const early = await page.evaluate(() =>
    getComputedStyle(document.documentElement)
      .getPropertyValue('--color-background')
      .trim(),
  );
  await waitForCatalog(page);
  const settled = await page.evaluate(() => ({
    bg: getComputedStyle(document.documentElement)
      .getPropertyValue('--color-background')
      .trim(),
    id: (window as any).services.themeManager.getCurrentThemeId(),
  }));

  expect(settled.id).toBe('wpi-light');
  expect(early).toBe(settled.bg);
});

test(
  'schedule export/import round-trips after the ScheduleState trim',
  { tag: '@quick' },
  async ({ page }) => {
    await load(page);

    const result = await page.evaluate(async () => {
      const svc: any = (window as any).services;
      const sms = svc.scheduleManagementService;
      await sms.initialize();
      const id = sms.getActiveScheduleId();

      const exported = await sms.exportSchedule(id);
      if (!exported.success || !exported.data)
        return { stage: 'export', ok: false };

      const parsed = JSON.parse(exported.data);
      const back = await sms.importScheduleInto(id, exported.data);
      return {
        stage: 'done',
        ok: back.success === true,
        // ApplicationState.toMinimalFormat(): v=version, a=activeScheduleId,
        // s=schedules, p=preferences. Those four methods are exactly what the
        // trim kept, so this asserts the surviving surface still works.
        minimalFormat:
          Array.isArray(parsed.s) && typeof parsed.v !== 'undefined',
        keys: Object.keys(parsed).slice(0, 6),
      };
    });
    expect(result.stage).toBe('done');
    expect(result.ok).toBe(true);
    expect(result.minimalFormat).toBe(true);
  },
);

test(
  'a profile written before the key registry still reads back',
  { tag: '@quick' },
  async ({ page }) => {
    // Seed storage exactly as the OLD hand-typed literals would have written it.
    await page.addInitScript(() => {
      localStorage.setItem(
        'wpi-planner-preferences',
        JSON.stringify({ theme: 'wpi-classic', bookmarkedCourseIds: [] }),
      );
      localStorage.setItem('wpi_visited', 'true');
      localStorage.setItem('selectedCoursesExpanded', 'false');
    });
    await load(page);

    const state = await page.evaluate(() => ({
      theme: (window as any).services.themeManager.getCurrentThemeId(),
      visited: localStorage.getItem('wpi_visited'),
      expanded: localStorage.getItem('selectedCoursesExpanded'),
      prefs: localStorage.getItem('wpi-planner-preferences'),
    }));
    expect(state.theme).toBe('wpi-classic'); // preferences key still resolves
    expect(state.visited).toBe('true'); // tutorial flag not reset
    expect(state.expanded).toBe('false'); // panel state preserved
    expect(state.prefs).toContain('wpi-classic');
  },
);

test('the themed confirm dialog replaces native confirm and prompt', async ({
  page,
}) => {
  let nativeDialog = false;
  page.on('dialog', async d => {
    nativeDialog = true;
    await d.dismiss();
  });
  await load(page);
  const modalUrl = await appModuleUrl(
    page,
    '/src/svelte/modals/modalState.svelte.ts',
  );
  const show = (options: Record<string, unknown>) =>
    page.evaluate(
      async ([url, opts]) => {
        const m: any = await import(url);
        (window as any).__answer = null;
        m.showConfirm({
          ...(opts as object),
          onConfirm: (v?: string) => {
            (window as any).__answer = v ?? true;
          },
        });
      },
      [modalUrl, options] as const,
    );
  const answer = () => page.evaluate(() => (window as any).__answer);

  await show({
    title: 'Delete schedule',
    message: 'Are you sure?',
    confirmLabel: 'Delete',
    variant: 'danger',
  });
  const confirm = page.locator('.modal-dialog:has-text("Delete schedule")');
  await expect(confirm.locator('.btn-danger')).toHaveText('Delete');
  await confirm.locator('.btn-danger').click();
  await expect.poll(answer).toBe(true);
  await expect(confirm).toHaveCount(0);

  // With a text input it stands in for prompt().
  await show({
    title: 'New schedule',
    message: 'Enter a name:',
    input: true,
    confirmLabel: 'Create',
  });
  const prompt = page.locator('.modal-dialog:has-text("New schedule")');
  await expect(prompt.locator('#confirm-primary-btn')).toBeDisabled();
  await prompt.locator('input[type="text"]').fill('Fall Plan');
  await prompt.locator('#confirm-primary-btn').click();
  await expect.poll(answer).toBe('Fall Plan');
  expect(nativeDialog).toBe(false);
});

/**
 * The wizard's selection used to be deep `$state`, i.e. a Proxy. It is handed
 * to the state layer as-is and ends up inside a persisted Schedule, which
 * crosses `postMessage` into the storage worker - and a Proxy is not
 * structured-cloneable. Every save of that schedule threw DataCloneError,
 * `executeSave` swallowed it, and the selection showed on the calendar until
 * the next reload. CS 2022's discussion was the reproducer.
 */
test(
  'a discussion picked in the wizard survives a reload',
  { tag: '@quick' },
  async ({ page }) => {
    // Otherwise the welcome tutorial auto-starts and its floating box covers the
    // wizard's footer buttons. This runs on every navigation, which is fine -
    // unlike clearing storage here, which would also wipe the reload this test
    // exists to survive.
    await page.addInitScript(() => localStorage.setItem('wpi_visited', 'true'));
    // Tall enough that the sidebar's auto-schedule footer doesn't overlap the
    // wizard's own footer buttons.
    await page.setViewportSize({ width: 1600, height: 1400 });
    await page.goto('/');
    await page.waitForFunction(
      () =>
        (window as any).services?.courseDataService?.getAllDepartments()
          ?.length > 0,
      undefined,
      { timeout: 30000 },
    );
    // Start from a known-empty profile, then reload so the app boots from it.
    // (Reloading also removes the race where clearAllData drops `wpi_visited`
    // before startApp reads it and the welcome tutorial launches over the panel.)
    await page.evaluate(() =>
      (window as any).services.profileStateManager.clearAllData(),
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () =>
        (window as any).services?.courseDataService?.getAllDepartments()
          ?.length > 0,
      undefined,
      { timeout: 30000 },
    );

    const wizardServiceUrl = await appModuleUrl(
      page,
      '/src/services/scheduling/componentWizardService.ts',
    );
    // WizardHost only renders inside the schedule page's sidebar.
    const uiStateUrl = await appModuleUrl(
      page,
      '/src/services/ui/uiState.svelte',
    );

    // CS 2022 Discrete Mathematics: lecture AL01 (348532) + discussion AD01 (348534).
    const opened = await page.evaluate(
      async ([wizardUrl, uiUrl]) => {
        const svc: any = (window as any).services;
        const course = svc.courseDataService
          .getAllDepartments()
          .flatMap((d: any) => d.courses)
          .find((c: any) => c.id === 'CS-2022-2026');
        if (!course) return null;
        const ui: any = await import(uiUrl);
        ui.setPage('schedule');
        await svc.courseSelectionService.selectCourse(course);
        const mod: any = await import(wizardUrl);
        mod.componentWizardService.openComponentWizard(course);
        return course.id;
      },
      [wizardServiceUrl, uiStateUrl],
    );
    expect(opened).toBe('CS-2022-2026');
    await page.waitForTimeout(600);

    // Before anything is picked, no crumb may claim completion.
    const discussionCrumb = page.locator('button[data-step="discussion"]');
    await page.locator('[data-crn="348532"]').click(); // lecture AL01
    await page.waitForTimeout(300);
    await expect(discussionCrumb).toHaveCount(1);
    expect(await discussionCrumb.getAttribute('class')).not.toMatch(
      /completed/,
    );
    await expect(discussionCrumb.locator('text=✓')).toHaveCount(0);

    await page.locator('#wizard-next-btn').click(); // -> discussion step
    await page.waitForTimeout(400);
    await page.locator('[data-crn="348534"]').click(); // discussion AD01
    await page.waitForTimeout(300);
    expect(await discussionCrumb.getAttribute('class')).toMatch(/completed/);

    await page.locator('#wizard-next-btn').click(); // Finish
    await page.waitForFunction(
      () => !(window as any).services.profileStateManager.hasPendingSaves(),
      undefined,
      { timeout: 15000 },
    );

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () =>
        (window as any).services?.courseDataService?.getAllDepartments()
          ?.length > 0,
      undefined,
      { timeout: 30000 },
    );

    const afterReload = await page.evaluate(() => {
      const svc: any = (window as any).services;
      const sc = svc.profileStateManager
        .getSelectedCourses()
        .find((c: any) => c.course.id === 'CS-2022-2026');
      return {
        lecture: sc?.selected?.lecture?.crn ?? null,
        discussion: sc?.selected?.discussion?.crn ?? null,
      };
    });
    console.log('after reload:', JSON.stringify(afterReload));

    expect(afterReload.lecture).toBe(348532);
    expect(afterReload.discussion).toBe(348534); // the whole point
    await expect(page.locator('.error-banner')).toHaveCount(0);
  },
);
