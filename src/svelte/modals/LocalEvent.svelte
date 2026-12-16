<script lang="ts">
  import { tick } from 'svelte';
  import {
    dateLabel,
    daysLabel,
    timeRangeLabel,
  } from '../../utils/localEventFormat';
  import { dur, reduceMotion } from '../transitions';
  import { fade } from 'svelte/transition';
  import TermToggle from '../ui/TermToggle.svelte';
  import ModalFooter from './ModalFooter.svelte';
  import Button from '../ui/Button.svelte';
  import Modal from './Modal.svelte';
  import { modalState } from './modalState.svelte';
  import type { LocalCalendarEvent } from '../../types/schedule';
  import { AcademicTerm, EventType } from '../../types/schedule';
  import { DayOfWeek } from '../../types/types';
  import SegmentButton from '../ui/SegmentButton.svelte';
  import { formatLocalDate } from '../../utils/localDate';
  import { QUARTER_TERMS } from '../../utils/typeGuards';
  import styles from '../../styles/components/local-event-modal.module.css';
  import Field from '../ui/Field.svelte';
  import TextField from '../ui/TextField.svelte';

  let { onRequestClose }: { onRequestClose: () => void } = $props();

  const payload = $derived(modalState.localEvent);

  interface DayOption {
    value: DayOfWeek;
    label: string;
    short: string;
  }
  const WEEKDAYS: DayOption[] = [
    { value: DayOfWeek.MONDAY, label: 'Monday', short: 'M' },
    { value: DayOfWeek.TUESDAY, label: 'Tuesday', short: 'T' },
    { value: DayOfWeek.WEDNESDAY, label: 'Wednesday', short: 'W' },
    { value: DayOfWeek.THURSDAY, label: 'Thursday', short: 'R' },
    { value: DayOfWeek.FRIDAY, label: 'Friday', short: 'F' },
  ];
  const TERMS = QUARTER_TERMS;

  function formatTime(hours: number, minutes: number): string {
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
  }
  // A time input holds "" while a field is blank or half typed; that must not
  // read as midnight.
  function parseTime(value: string): { hours: number; minutes: number } | null {
    const m = /^(\d{1,2}):(\d{2})$/.exec(value);
    return m ? { hours: Number(m[1]), minutes: Number(m[2]) } : null;
  }
  function todayDate(): string {
    return formatLocalDate();
  }

  const existing = $derived(payload?.existingEvent);
  const isEditMode = $derived(!!existing);

  // Form state, initialised from the existing event (edit) or defaults (add).
  // Keyed on payload identity so opening the modal afresh re-seeds the fields.
  let title = $state('');
  let description = $state('');
  let eventType = $state<EventType>(EventType.RECURRING);
  let date = $state(todayDate());
  let startTime = $state('09:00');
  let endTime = $state('10:00');
  let selectedDays = $state<Set<DayOfWeek>>(new Set([DayOfWeek.MONDAY]));
  let selectedTerms = $state<Set<string>>(new Set(TERMS));

  let attempted = $state(false);
  let showDescription = $state(false);
  let endEdited = $state(false);
  let form = $state<HTMLFormElement>();

  const recurring = $derived(eventType === EventType.RECURRING);
  const start = $derived(parseTime(startTime));
  const end = $derived(parseTime(endTime));
  const duration = $derived(
    start && end
      ? (end.hours - start.hours) * 60 + end.minutes - start.minutes
      : 0,
  );
  const endError = $derived(
    !end
      ? 'Enter an end time.'
      : start && duration <= 0
        ? 'End time must be after the start time.'
        : undefined,
  );
  const missingDays = $derived(recurring && !selectedDays.size);
  const missingTerms = $derived(recurring && !selectedTerms.size);
  const missingDate = $derived(!recurring && !date);
  const allTerms = $derived(TERMS.every(term => selectedTerms.has(term)));
  const allDays = $derived(WEEKDAYS.every(day => selectedDays.has(day.value)));

  const summary = $derived.by(() => {
    if (missingDays) return 'Choose the days this event repeats.';
    if (missingTerms) return 'Choose the terms this event runs in.';
    if (missingDate) return 'Choose a date for this event.';
    if (!start || !end || duration <= 0)
      return 'Choose a start and end time on the same day.';
    const when = recurring
      ? allDays
        ? 'Every weekday'
        : daysLabel([...selectedDays])
      : dateLabel(date);
    const terms = TERMS.filter(term => selectedTerms.has(term));
    const termLabel = allTerms
      ? 'All terms'
      : (terms.length === 1 ? 'Term ' : 'Terms ') + terms.join(', ');
    const length = [
      Math.floor(duration / 60) && Math.floor(duration / 60) + 'h',
      duration % 60 && (duration % 60) + 'm',
    ]
      .filter(Boolean)
      .join(' ');
    return [
      when,
      timeRangeLabel(start, end).replace('-', '–') + ' (' + length + ')',
      recurring && termLabel,
    ]
      .filter(Boolean)
      .join(' · ');
  });

  // Suggest an hour for a new event until the user chooses an end time.
  function updateEnd(): void {
    const value = parseTime(startTime);
    if (isEditMode || endEdited || !value) return;
    endTime =
      value.hours === 23 ? '23:59' : formatTime(value.hours + 1, value.minutes);
  }

  // Measure the actual fields so switching modes also works with wrapped
  // labels and validation messages. Only animate changes made by the user.
  let scheduleFields = $state<HTMLDivElement>();
  let descriptionFields = $state<HTMLDivElement>();

  async function resizeFields(
    node: HTMLElement | undefined,
    change: () => void,
  ): Promise<void> {
    const before = node?.getBoundingClientRect().height;
    change();
    await tick();
    if (!node || !before || reduceMotion) return;
    node.getAnimations().forEach(animation => animation.cancel());
    const after = node.getBoundingClientRect().height;
    node.animate(
      [
        { height: before + 'px', overflow: 'clip' },
        { height: after + 'px', overflow: 'clip' },
      ],
      { duration: dur(200), easing: 'ease-out' },
    );
  }

  function chooseType(type: EventType): void {
    if (type === eventType) return;
    void resizeFields(scheduleFields, () => (eventType = type));
  }

  async function revealDescription(): Promise<void> {
    await resizeFields(descriptionFields, () => (showDescription = true));
    form?.querySelector('textarea')?.focus();
  }

  // Re-seed whenever a (new) payload arrives.
  let seededFor: object | null = null;
  $effect(() => {
    const p = payload;
    if (!p || p === seededFor) return;
    seededFor = p;
    const ev = p.existingEvent;
    title = ev?.title ?? '';
    description = ev?.description ?? '';
    eventType = ev?.eventType ?? EventType.RECURRING;
    date = ev?.date ?? todayDate();
    startTime = ev?.startTime
      ? formatTime(ev.startTime.hours, ev.startTime.minutes)
      : '09:00';
    endTime = ev?.endTime
      ? formatTime(ev.endTime.hours, ev.endTime.minutes)
      : '10:00';
    selectedDays = new Set(ev?.days?.length ? ev.days : [DayOfWeek.MONDAY]);
    selectedTerms = new Set(ev?.terms?.length ? ev.terms : TERMS);
    attempted = false;
    endEdited = false;
    showDescription = !!ev?.description;
  });

  function toggleDay(day: DayOfWeek): void {
    const next = new Set(selectedDays);
    if (next.has(day)) next.delete(day);
    else next.add(day);
    selectedDays = next;
  }

  function toggleTerm(term: string): void {
    const next = new Set(selectedTerms);
    if (next.has(term)) next.delete(term);
    else next.add(term);
    selectedTerms = next;
  }

  async function save(close: () => void): Promise<void> {
    if (!payload) return;
    attempted = true;
    if (
      !title.trim() ||
      !start ||
      !end ||
      endError ||
      missingDate ||
      missingDays ||
      missingTerms
    ) {
      await tick();
      form
        ?.querySelector<HTMLElement>('.field--error :is(input, button)')
        ?.focus();
      return;
    }

    const eventData: Omit<
      LocalCalendarEvent,
      'id' | 'createdAt' | 'updatedAt'
    > = {
      title: title.trim(),
      description: description.trim() || undefined,
      eventType,
      startTime: start,
      endTime: end,
      visible: true,
    };

    if (eventType === EventType.ONE_TIME) {
      eventData.date = date;
    } else {
      eventData.days = Array.from(selectedDays);
      eventData.terms = Array.from(selectedTerms) as AcademicTerm[];
    }

    payload.onSave(eventData);
    close();
  }
</script>

{#if payload}
  <Modal
    typeId="local-event"
    title={isEditMode ? 'Edit Event' : 'Add Event'}
    showHeader
    dialogClass="local-event-dialog"
    {onRequestClose}
  >
    {#snippet children(close)}
      <form
        id="local-event-form"
        novalidate
        bind:this={form}
        class="modal-body {styles.form}"
        onsubmit={e => {
          e.preventDefault();
          void save(close);
        }}
      >
        <TextField
          id="event-title"
          label="Event name"
          required
          autofocus
          error={attempted && !title.trim() ? 'Enter a title.' : undefined}
          bind:value={title}
        />

        <div class={styles.times}>
          <TextField
            id="event-start"
            type="time"
            label="Start time"
            required
            error={attempted && !start ? 'Enter a start time.' : undefined}
            bind:value={startTime}
            oninput={updateEnd}
          />
          <TextField
            id="event-end"
            type="time"
            label="End time"
            required
            error={attempted || (endEdited && end) ? endError : undefined}
            bind:value={endTime}
            oninput={() => (endEdited = true)}
          />
        </div>

        <div
          class="filter-segmented-control"
          role="group"
          aria-label="Event type"
        >
          <SegmentButton
            selected={recurring}
            onclick={() => chooseType(EventType.RECURRING)}
            >Recurring</SegmentButton
          >
          <SegmentButton
            selected={!recurring}
            onclick={() => chooseType(EventType.ONE_TIME)}
            >One-time</SegmentButton
          >
        </div>

        <div bind:this={scheduleFields} class={styles.fields}>
          {#if recurring}
            <div class={styles.weekly} in:fade={{ duration: dur(180) }}>
              <Field
                group
                required
                label="Repeat every week on"
                controlId="event-days"
                error={attempted && missingDays
                  ? 'Pick at least one day.'
                  : undefined}
              >
                <div class={styles.days}>
                  {#each WEEKDAYS as day (day.value)}
                    <Button
                      variant={selectedDays.has(day.value)
                        ? 'primary'
                        : 'secondary'}
                      aria-pressed={selectedDays.has(day.value)}
                      aria-label={day.label}
                      title={day.label}
                      onclick={() => toggleDay(day.value)}>{day.short}</Button
                    >
                  {/each}
                </div>
              </Field>

              <Field
                group
                required
                label="Terms"
                controlId="event-terms"
                error={attempted && missingTerms
                  ? 'Pick at least one term.'
                  : undefined}
              >
                <div class="filter-term-row {styles.terms}">
                  {#each TERMS as term (term)}
                    <TermToggle
                      {term}
                      label="Term {term}"
                      name="terms"
                      checked={selectedTerms.has(term)}
                      onchange={() => toggleTerm(term)}
                    />
                  {/each}
                </div>
              </Field>
            </div>
          {:else}
            <div in:fade={{ duration: dur(180) }}>
              <TextField
                id="event-date"
                type="date"
                label="Date"
                required
                error={attempted && missingDate ? 'Pick a date.' : undefined}
                bind:value={date}
                hint="Included in calendar exports. Hidden on the weekly grid."
              />
            </div>
          {/if}
        </div>

        <div bind:this={descriptionFields} class={styles.fields}>
          {#if showDescription}
            <div in:fade={{ duration: dur(180) }}>
              <TextField
                id="event-description"
                label="Description (optional)"
                multiline
                bind:value={description}
              />
            </div>
          {:else}
            <Button
              class={styles.description}
              variant="quiet"
              compact
              onclick={revealDescription}>Add description</Button
            >
          {/if}
        </div>
        <div class={styles.summary} role="status">{summary}</div>
      </form>
      <ModalFooter>
        {#if isEditMode && payload.onDelete}
          <Button
            id="delete-event-btn"
            variant="danger"
            class={styles['footer-start']}
            onclick={() => payload.onDelete?.()}
          >
            Delete event
          </Button>
        {/if}
        <Button variant="secondary" onclick={close}>Cancel</Button>
        <Button variant="primary" type="submit" form="local-event-form">
          {isEditMode ? 'Save Changes' : 'Add Event'}
        </Button>
      </ModalFooter>
    {/snippet}
  </Modal>
{/if}
