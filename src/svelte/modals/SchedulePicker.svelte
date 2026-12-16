<script lang="ts">
  import { tick } from 'svelte';
  import Modal from './Modal.svelte';
  import { showConfirm } from './modalState.svelte';
  import { appState } from '../../core/state/appState.svelte';
  import { getInlineSVG } from '../../utils/iconPaths';
  import { triggerFileDownload } from '../../utils/download';
  import { logger } from '../../utils/logger';
  import { showAppError, uiState } from '../../services/ui/uiState.svelte';
  import {
    isWorkbook,
    type DegreeImportService,
  } from '../../services/degree/degreeImportService';
  import type { ScheduleManagementService } from '../../services/selection/ScheduleManagementService';
  import type { Schedule } from '../../types/schedule';
  import styles from '../../styles/components/schedule-picker-modal.module.css';
  import { clickOutside } from '../clickOutside';
  import { menuKeys, focusMenuItem, openingKey } from '../menuKeys';

  let {
    scheduleManagementService,
    degreeImportService,
    onRequestClose,
  }: {
    scheduleManagementService: ScheduleManagementService;
    degreeImportService: DegreeImportService;
    onRequestClose: () => void;
  } = $props();

  // Menu (⋮) popup geometry.
  const MENU_OFFSET = 4;
  const VIEWPORT_PADDING = 8;

  const schedules = $derived(appState.schedules);
  const activeScheduleId = $derived(appState.activeSchedule?.id ?? null);

  let listEl = $state<HTMLElement>();

  // Per-item ⋮ menu
  let openMenuId = $state<string | null>(null);
  // The ⋮ button that opened it: clicks there toggle rather than close-outside.
  let menuTrigger = $state<HTMLElement | null>(null);
  let menuPos = $state<{ left: number; top: number }>({ left: 0, top: 0 });

  // `focus` puts the keyboard on an item as the menu opens: Enter or Space on
  // the button (a click with detail 0) or an arrow key. A mouse click leaves
  // focus on the button.
  async function openMenu(
    trigger: HTMLElement,
    scheduleId: string,
    focus: 'first' | 'last' | null,
  ): Promise<void> {
    menuTrigger = trigger;
    const btnRect = trigger.getBoundingClientRect();
    openMenuId = scheduleId;
    // Position from the menu's real size once it renders: its height depends
    // on how many actions the row offers.
    await tick();
    const menu = listEl?.querySelector<HTMLElement>(
      `[data-schedule-id="${CSS.escape(scheduleId)}"] [data-visible="true"]`,
    );
    if (!menu) return;
    if (focus) focusMenuItem(menu, focus);
    const { width, height } = menu.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = btnRect.right - width;
    let top = btnRect.bottom + MENU_OFFSET;
    if (left < VIEWPORT_PADDING) left = VIEWPORT_PADDING;
    else if (left + width > vw - VIEWPORT_PADDING)
      left = vw - width - VIEWPORT_PADDING;
    if (top + height > vh - VIEWPORT_PADDING)
      top = btnRect.top - height - MENU_OFFSET;
    // Neither side has room: pin it inside the window.
    if (top < VIEWPORT_PADDING)
      top = Math.max(VIEWPORT_PADDING, vh - height - VIEWPORT_PADDING);

    menuPos = { left, top };
  }

  function toggleMenu(e: MouseEvent, scheduleId: string): void {
    if (openMenuId === scheduleId) closeMenus();
    else
      void openMenu(
        e.currentTarget as HTMLElement,
        scheduleId,
        e.detail === 0 ? 'first' : null,
      );
  }

  function onMenuButtonKeydown(e: KeyboardEvent, scheduleId: string): void {
    const which = openingKey(e);
    if (!which) return;
    e.preventDefault();
    if (openMenuId === scheduleId) {
      const menu = listEl?.querySelector<HTMLElement>(
        `[data-schedule-id="${CSS.escape(scheduleId)}"] [data-visible="true"]`,
      );
      focusMenuItem(menu, which);
    } else void openMenu(e.currentTarget as HTMLElement, scheduleId, which);
  }

  function closeMenus(): void {
    openMenuId = null;
  }

  // A click on the dimmed page closes only the menu; Modal would otherwise
  // take the same click as a dismissal of the whole window.
  function onMenuOutside(e: MouseEvent): void {
    closeMenus();
    if (!(e.target as Element).closest('.modal-dialog')) e.stopPropagation();
  }

  // Inline rename: the name itself turns editable, so its letters stay where
  // they are and wrap as they did, which a field swapped in can't do.
  let editingId = $state<string | null>(null);
  let editValue = $state('');

  async function startEdit(schedule: Schedule): Promise<void> {
    editingId = schedule.id;
    editValue = schedule.name;
    await tick();
    const name = listEl?.querySelector<HTMLElement>(
      `[data-schedule-id="${CSS.escape(schedule.id)}"] [role="textbox"]`,
    );
    if (!name) return;
    name.focus();
    getSelection()?.selectAllChildren(name);
  }
  async function commitEdit(schedule: Schedule): Promise<void> {
    // Escape clears editingId first; removing the field then blurs it, and
    // that blur must not save.
    if (editingId !== schedule.id) return;
    // A paste can bring line breaks along.
    const newName = editValue.replace(/\s+/g, ' ').trim();
    if (newName && newName !== schedule.name) {
      await attempt('rename', () =>
        scheduleManagementService.renameSchedule(schedule.id, newName),
      );
    }
    editingId = null;
  }
  function onEditKeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault();
      (e.currentTarget as HTMLElement).blur();
    } else if (e.key === 'Escape') {
      // preventDefault tells Modal the key was used, so the picker stays open.
      e.preventDefault();
      editingId = null;
    }
  }

  // Copy-into mode: "Copy Into" picks the source, then clicking another row
  // picks the target. Keyed off copySource rather than the id, so the mode
  // ends by itself if the source schedule goes away (e.g. undone).
  let copySourceId = $state<string | null>(null);
  const copySource = $derived(
    schedules.find(s => s.id === copySourceId) ?? null,
  );

  async function startCopy(schedule: Schedule): Promise<void> {
    copySourceId = schedule.id;
    // The Copy Into button is replaced by the copy-mode row content, so move
    // focus to the first target instead of letting it fall to <body>.
    await tick();
    listEl?.querySelector<HTMLElement>('.copy-target-btn')?.focus();
  }

  async function copyInto(targetId: string): Promise<void> {
    const source = copySource;
    copySourceId = null;
    if (!source) return;
    await attempt('copy', () =>
      scheduleManagementService.copyScheduleInto(source.id, targetId),
    );
  }

  function onNameClick(schedule: Schedule): void {
    if (copySource) {
      if (schedule.id !== copySource.id) void copyInto(schedule.id);
      return;
    }
    if (editingId !== schedule.id) void switchToSchedule(schedule.id);
  }

  // Capture phase, so this runs before Modal's Escape handler: Escape backs
  // out of an open menu or copy mode first, and only then closes the picker.
  // Only while the picker is the top modal: a confirm stacked over it gets the
  // key instead.
  function onWindowKeydownCapture(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    if (uiState.openModals.at(-1) !== 'schedule-picker') return;
    if (openMenuId) {
      e.preventDefault();
      menuTrigger?.focus();
      closeMenus();
    } else if (copySource) {
      e.preventDefault();
      copySourceId = null;
    }
  }

  // Schedule actions
  //
  // The service methods report failure by returning {success:false, error}
  // rather than throwing, so the result needs checking as well as the catch.
  async function attempt(
    verb: string,
    op: () => Promise<{ success: boolean; error?: string }>,
  ): Promise<void> {
    try {
      const result = await op();
      if (!result.success) {
        showAppError(
          `${verb[0].toUpperCase()}${verb.slice(1)} failed: ${result.error || 'Unknown error'}`,
        );
      }
    } catch (error) {
      logger.error(`Failed to ${verb} schedule:`, error);
      showAppError(`Failed to ${verb} schedule. Please try again.`);
    }
  }

  async function switchToSchedule(scheduleId: string): Promise<void> {
    try {
      const result =
        await scheduleManagementService.setActiveSchedule(scheduleId);
      if (!result.success) {
        logger.error('Failed to switch schedule:', result.error);
        showAppError(result.error ?? 'Failed to switch schedule.');
      }
    } catch (error) {
      logger.error('Failed to switch schedule:', error);
      showAppError('Failed to switch schedule. Please try again.');
    }
  }

  async function menuAction(verb: string, run: () => unknown): Promise<void> {
    // The menu item is about to hide; the button that opened it keeps the
    // keyboard's place (rename moves on to its field).
    if (openMenuId) menuTrigger?.focus();
    closeMenus();
    try {
      await run();
    } catch (error) {
      logger.error(`Failed to ${verb} schedule:`, error);
      showAppError(`Failed to ${verb} schedule. Please try again.`);
    }
  }

  async function duplicateSchedule(schedule: Schedule): Promise<void> {
    await attempt('duplicate', () =>
      scheduleManagementService.duplicateSchedule(
        schedule.id,
        `${schedule.name} (Copy)`,
      ),
    );
  }

  // showConfirm fires onConfirm later, from the modal, by which point
  // menuAction's try/catch is off the stack, so each confirm handler surfaces
  // its own failure (attempt does).
  async function confirmDelete(schedule: Schedule): Promise<void> {
    await attempt('delete', () =>
      scheduleManagementService.deleteSchedule(schedule.id),
    );
  }

  function deleteSchedule(schedule: Schedule): void {
    showConfirm({
      title: 'Delete schedule',
      message: `Are you sure you want to delete "${schedule.name}"?`,
      confirmLabel: 'Delete',
      variant: 'danger',
      onConfirm: () => {
        void confirmDelete(schedule);
      },
    });
  }

  async function confirmCreate(name?: string): Promise<void> {
    if (!name) return;
    await attempt('create', () =>
      scheduleManagementService.createNewSchedule(name),
    );
  }

  function createNewSchedule(): void {
    showConfirm({
      title: 'New schedule',
      message: 'Enter a name for the new schedule:',
      confirmLabel: 'Create',
      input: true,
      placeholder: 'Schedule name',
      onConfirm: name => {
        void confirmCreate(name);
      },
    });
  }

  async function exportSchedule(scheduleId: string): Promise<void> {
    const result = await scheduleManagementService.exportSchedule(scheduleId);
    if (result.success && result.data) {
      const schedule = scheduleManagementService.getScheduleById(scheduleId);
      triggerFileDownload(
        result.data,
        `${schedule?.name || 'schedule'}.json`,
        'application/json',
      );
    } else {
      showAppError(`Export failed: ${result.error || 'Unknown error'}`);
    }
  }

  async function exportScheduleICS(scheduleId: string): Promise<void> {
    const result =
      await scheduleManagementService.exportScheduleICS(scheduleId);
    if (result.success && result.data) {
      const schedule = scheduleManagementService.getScheduleById(scheduleId);
      triggerFileDownload(
        result.data,
        `${schedule?.name || 'schedule'}.ics`,
        'text/calendar',
      );
    } else {
      showAppError(`ICS Export failed: ${result.error || 'Unknown error'}`);
    }
  }

  // One hidden input (bottom of this component) serves both import paths.
  // pendingImport is the target: a schedule id, or 'new' to create one.
  let fileInput = $state<HTMLInputElement | null>(null);
  let pendingImport = $state<string | null>(null);

  function chooseFile(target: string, accept: string): void {
    pendingImport = target;
    if (!fileInput) return;
    // Set here, not bound: the dialog opens before Svelte would update it.
    fileInput.accept = accept;
    fileInput.click();
  }

  function importSchedule(scheduleId: string): void {
    chooseFile(scheduleId, '.json');
  }

  // Creates a NEW schedule from the chosen file: a planner export, or the
  // progress export from Workday.
  function importNew(): void {
    chooseFile('new', '.json,.xlsx');
  }

  async function onFileChosen(): Promise<void> {
    const file = fileInput?.files?.[0];
    const target = pendingImport;
    pendingImport = null;
    if (fileInput) fileInput.value = ''; // allow re-picking the same file
    if (file && target) await importInto(target, file);
  }

  async function importInto(target: string, file: File): Promise<void> {
    if (target === 'new' && isWorkbook(file)) {
      await degreeImportService.importFromFile(file);
      return;
    }
    try {
      const text = await file.text();
      const result =
        target === 'new'
          ? await scheduleManagementService.importSchedulesFromFile(
              text,
              file.name.replace(/\.json$/i, ''),
            )
          : await scheduleManagementService.importScheduleInto(target, text);
      if (!result.success) {
        showAppError(`Import failed: ${result.error}`);
        return;
      }
      // Only switched to once the import succeeded, so a bad file leaves the
      // selection alone.
      if (target === 'new' && result.schedule) {
        await switchToSchedule(result.schedule.id);
      }
      const notes = [result.message, ...(result.warnings ?? [])].filter(
        (note): note is string => !!note,
      );
      if (notes.length > 0) {
        showConfirm({
          title: 'Import finished',
          message: notes.join('\n'),
          confirmLabel: 'OK',
          notice: true,
          onConfirm: () => {},
        });
      }
    } catch (error) {
      logger.error('Failed to import schedule:', error);
      showAppError('Failed to import schedule. Please check the file format.');
    }
  }

  async function exportAllSchedules(): Promise<void> {
    const result = await scheduleManagementService.exportAllSchedules();
    if (result.success && result.data) {
      const timestamp = new Date().toISOString().split('T')[0];
      triggerFileDownload(
        result.data,
        `wpi-schedules-${timestamp}.json`,
        'application/json',
      );
    } else {
      showAppError(`Export failed: ${result.error || 'Unknown error'}`);
    }
  }
</script>

<svelte:window onkeydowncapture={onWindowKeydownCapture} />

<Modal
  typeId="schedule-picker"
  title="Schedules"
  showHeader
  dialogClass="schedule-picker-modal-dialog"
  noTransform
  onFileDrop={file => void importInto('new', file)}
  fileDropLabel="Drop to import as a schedule"
  {onRequestClose}
>
  <div class="modal-body schedule-picker-body">
    <div class="schedule-list" bind:this={listEl}>
      {#if copySource}
        <div class="schedule-copy-banner" role="status">
          <span
            >Click a schedule to copy the courses from <strong
              >{copySource.name}</strong
            > into it.</span
          >
          <button
            class="btn btn-secondary"
            onclick={() => (copySourceId = null)}>Cancel</button
          >
        </div>
      {/if}
      {#if schedules.length === 0}
        <div class="schedule-list-empty">No schedules found</div>
      {:else}
        {#each schedules as schedule (schedule.id)}
          {@const isActive = schedule.id === activeScheduleId}
          <div
            class="schedule-item"
            class:active={isActive}
            class:copy-source={copySource?.id === schedule.id}
            class:copy-target={copySource !== null &&
              copySource.id !== schedule.id}
            data-schedule-id={schedule.id}
          >
            <div class="schedule-item-info">
              {#if editingId === schedule.id}
                <span
                  class="schedule-name-edit"
                  role="textbox"
                  tabindex="0"
                  aria-label="Schedule name"
                  contenteditable="plaintext-only"
                  spellcheck="false"
                  enterkeyhint="done"
                  bind:innerText={editValue}
                  onblur={() => commitEdit(schedule)}
                  onkeydown={onEditKeydown}
                ></span>
              {:else}
                <!-- The name is the row's switch; its ::after stretches over the
                     row so a click anywhere on it works too. -->
                <button
                  type="button"
                  class="schedule-item-name"
                  aria-current={isActive ? 'true' : undefined}
                  aria-describedby="schedule-details-{schedule.id}"
                  tabindex={copySource ? -1 : 0}
                  onclick={() => onNameClick(schedule)}
                  ondblclick={() => {
                    if (!copySource) void startEdit(schedule);
                  }}
                >
                  {schedule.name}
                </button>
              {/if}
              <div
                class="schedule-item-details"
                id="schedule-details-{schedule.id}"
              >
                {schedule.selectedCourses.length} course{schedule
                  .selectedCourses.length === 1
                  ? ''
                  : 's'}
              </div>
            </div>

            {#if copySource?.id === schedule.id}
              <div class="schedule-item-actions copy-hint">Copying from</div>
            {:else if copySource}
              <div class="schedule-item-actions">
                <button
                  class="btn-link copy-hint copy-target-btn"
                  aria-label="Copy here: {schedule.name}"
                  onclick={() => void copyInto(schedule.id)}>Copy here</button
                >
              </div>
            {:else}
              <div class="schedule-item-actions">
                <button
                  class="btn-link inline-action-btn"
                  aria-label="Rename {schedule.name}"
                  onclick={() =>
                    void menuAction('rename', () => startEdit(schedule))}
                  >Rename</button
                >
                <button
                  class="btn-link inline-action-btn"
                  aria-label="Duplicate {schedule.name}"
                  onclick={() =>
                    void menuAction('duplicate', () =>
                      duplicateSchedule(schedule),
                    )}>Duplicate</button
                >
                <button
                  class="btn-link {styles['menuBtn']}"
                  title="More options"
                  aria-label="More options for {schedule.name}"
                  aria-haspopup="menu"
                  aria-expanded={openMenuId === schedule.id}
                  onkeydown={e => onMenuButtonKeydown(e, schedule.id)}
                  onclick={e => toggleMenu(e, schedule.id)}
                  >{@html getInlineSVG(
                    'DOTS_VERTICAL',
                    styles['menuIcon'],
                  )}</button
                >
              </div>
            {/if}

            <div
              class={styles['scheduleItemMenu']}
              data-visible={openMenuId === schedule.id}
              role="menu"
              aria-label="Actions for {schedule.name}"
              use:clickOutside={{
                enabled: openMenuId === schedule.id,
                ignore: menuTrigger,
                onOutside: onMenuOutside,
              }}
              use:menuKeys={{ trigger: menuTrigger, onClose: closeMenus }}
              style:left={`${menuPos.left}px`}
              style:top={`${menuPos.top}px`}
            >
              <button
                class="{styles['menuAction']} {styles['inlineAbove']}"
                role="menuitem"
                onclick={() =>
                  void menuAction('rename', () => startEdit(schedule))}
                >Rename</button
              >
              <button
                class="{styles['menuAction']} {styles['inlineAbove']}"
                role="menuitem"
                onclick={() =>
                  void menuAction('duplicate', () =>
                    duplicateSchedule(schedule),
                  )}>Duplicate</button
              >
              {#if schedules.length > 1}
                <button
                  class={styles['menuAction']}
                  role="menuitem"
                  onclick={() =>
                    void menuAction('copy-into', () => startCopy(schedule))}
                  >Copy Into</button
                >
              {/if}
              <button
                class={styles['menuAction']}
                role="menuitem"
                onclick={() =>
                  void menuAction('export', () => exportSchedule(schedule.id))}
                >Export</button
              >
              <button
                class={styles['menuAction']}
                role="menuitem"
                onclick={() =>
                  void menuAction('export-ics', () =>
                    exportScheduleICS(schedule.id),
                  )}>Export ICS</button
              >
              <button
                class={styles['menuAction']}
                role="menuitem"
                onclick={() =>
                  void menuAction('import', () => importSchedule(schedule.id))}
                >Import</button
              >
              {#if schedules.length > 1}
                <button
                  class="{styles['menuAction']} {styles['danger']}"
                  role="menuitem"
                  onclick={() =>
                    void menuAction('delete', () => deleteSchedule(schedule))}
                  >Delete</button
                >
              {/if}
            </div>
          </div>
        {/each}
      {/if}
    </div>
    <!-- Outside the scrolling list, so they stay in reach however many
         schedules there are. -->
    <div class="schedule-list-actions">
      <button
        class="btn btn-primary"
        id="new-schedule-btn"
        onclick={createNewSchedule}
        >{@html getInlineSVG('CALENDAR_PLUS', 'modal-footer-icon')}<span
          class="btn-text"
        >
          New Schedule</span
        ></button
      >
      <button
        class="btn btn-secondary"
        id="import-schedule-btn"
        onclick={importNew}
        >{@html getInlineSVG('CALENDAR_DOWN', 'modal-footer-icon')}<span
          class="btn-text"
        >
          Import</span
        ></button
      >
      <button
        class="btn btn-secondary"
        id="export-all-schedules-btn"
        onclick={exportAllSchedules}
        >{@html getInlineSVG('CALENDAR_UP', 'modal-footer-icon')}<span
          class="btn-text"
        >
          Export All</span
        ></button
      >
    </div>
  </div>

  <!-- Hidden but real, so a button can open it and tests can fill it. -->
  <input bind:this={fileInput} type="file" hidden onchange={onFileChosen} />
</Modal>
