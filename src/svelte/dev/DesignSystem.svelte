<script lang="ts">
  import { ThemeManager } from '../../themes/ThemeManager';
  import { AcademicTerm } from '../../types/schedule';
  import { DayOfWeek, PeriodType, type Section } from '../../types/types';
  import Button from '../ui/Button.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import TermBadge from '../ui/TermBadge.svelte';
  import TextField from '../ui/TextField.svelte';
  import SectionSummary from '../ui/SectionSummary.svelte';
  import ProfessorRatings from '../ui/ProfessorRatings.svelte';
  import EmptyState from '../ui/EmptyState.svelte';
  import EventSummary from '../ui/EventSummary.svelte';
  import OptionPicker from '../ui/OptionPicker.svelte';
  import SegmentButton from '../ui/SegmentButton.svelte';
  import TermToggle from '../ui/TermToggle.svelte';

  const manager = ThemeManager.getInstance();
  let theme = $state(manager.getCurrentThemeId());
  let seats = $state(9);
  let chosen = $state(false);
  let bookmarked = $state(false);
  let name = $state('Fall schedule');
  let applied = $state('');
  const PROGRAMS = ['Architectural Engineering', 'Biology', 'Chemistry'];
  let program = $state(PROGRAMS[1]);
  let recurring = $state(true);
  let terms = $state(['A', 'B']);
  const capacity = $derived({
    seats: 25,
    seatsAvailable: seats,
    actualWaitlist: 0,
    maxWaitlist: 5,
  });
  const section = $derived<Section>({
    ...capacity,
    number: 'B01',
    crn: 349672,
    computedTerm: AcademicTerm.B,
    isOnlineGrad: false,
    meetsWith: [],
    deliveryMode: 'In-Person',
    status: seats ? 'Open' : 'Closed',
    startDate: '',
    endDate: '',
    periods: [
      {
        ...capacity,
        type: PeriodType.LECTURE,
        instructors: ['Sample instructor'],
        startTime: { hours: 9, minutes: 0, displayTime: '9:00 AM' },
        endTime: { hours: 9, minutes: 50, displayTime: '9:50 AM' },
        location: 'Olin Hall 126',
        building: 'Olin Hall',
        room: '126',
        days: new Set([
          DayOfWeek.MONDAY,
          DayOfWeek.TUESDAY,
          DayOfWeek.THURSDAY,
          DayOfWeek.FRIDAY,
        ]),
      },
    ],
  });
</script>

<main>
  <header>
    <div>
      <p>WPI Planner · Development</p>
      <h1>Design system</h1>
    </div>
    <a class="btn btn-secondary" href={import.meta.env.BASE_URL}
      >Back to planner</a
    >
  </header>
  <div class="row" role="group" aria-label="Preview theme">
    {#each manager.getAvailableThemes() as option (option.id)}
      <Button
        aria-pressed={option.id === theme}
        variant={option.id === theme ? 'primary' : 'secondary'}
        onclick={() => {
          manager.setTheme(option.id, { persist: false });
          theme = option.id;
        }}>{option.name}</Button
      >
    {/each}
  </div>
  <div class="grid">
    <section>
      <h2>Course selection</h2>
      <div class="planner-card">
        <div class="row">
          <h3>AB 1532</h3>
          <TermBadge term="A" status="full" /><TermBadge
            term="B"
            status={seats ? 'open' : 'full'}
          /><TermBadge term="C" status="unavailable" /><TermBadge
            term="D"
            status="interest"
          />
        </div>
        <SectionSummary {section} selected={chosen} kind="Lecture" />
        <div class="row">
          <Button
            variant="primary"
            aria-pressed={chosen}
            onclick={() => (chosen = !chosen)}
            >{chosen ? 'Deselect lecture' : 'Select lecture'}</Button
          >
          <IconButton
            icon={bookmarked ? 'BOOKMARK_FILLED' : 'BOOKMARK'}
            label="Bookmark"
            aria-pressed={bookmarked}
            onclick={() => (bookmarked = !bookmarked)}
          />
        </div>
        <label
          >Seats open · {seats}<input
            type="range"
            min="0"
            max="25"
            bind:value={seats}
          /></label
        >
      </div>
      <h2>Instructor ratings</h2>
      <div class="planner-card">
        <ProfessorRatings
          ratings={{
            rating: 4,
            difficulty: 3,
            wouldTakeAgain: 100,
            numRatings: 12,
          }}
        />
      </div>
    </section>
    <section>
      <h2>Fields and actions</h2>
      <div class="planner-card">
        <TextField
          id="example-name"
          label="Schedule name"
          bind:value={name}
          error={!name.trim() ? 'Enter a schedule name.' : undefined}
        />
        <div class="row">
          <Button
            variant="primary"
            icon="CHECK"
            disabled={!name.trim()}
            onclick={() => (applied = name.trim())}>Apply</Button
          >
          <Button onclick={() => (name = 'Fall schedule')}>Reset</Button>
          <Button variant="quiet" onclick={() => (name = '')}>Clear</Button>
          <Button variant="danger" disabled>Delete</Button>
        </div>
        <output aria-live="polite"
          >{applied && applied === name.trim()
            ? 'Previewing ' + applied
            : ''}</output
        >
      </div>
      <h2>Choices</h2>
      <div class="planner-card">
        <OptionPicker
          label="Program"
          value={program}
          options={PROGRAMS.map(value => ({ value, label: value }))}
          search="Search programs"
          section={label => label[0]}
          onchange={value => (program = value)}
        />
        <div class="segmented-control" role="group" aria-label="Event type">
          <SegmentButton
            icon="CALENDAR_REPEAT"
            selected={recurring}
            onclick={() => (recurring = true)}>Recurring</SegmentButton
          >
          <SegmentButton
            icon="CALENDAR_DOWN"
            selected={!recurring}
            onclick={() => (recurring = false)}>One-time</SegmentButton
          >
        </div>
        <div class="term-row" role="group" aria-label="Event terms">
          {#each ['A', 'B', 'C', 'D'] as term (term)}
            <TermToggle
              {term}
              checked={terms.includes(term)}
              onchange={on =>
                (terms = on ? [...terms, term] : terms.filter(t => t !== term))}
            />
          {/each}
        </div>
        <EventSummary
          title="Study group"
          when={recurring ? 'Mon, Thu' : 'Wed, Nov 11, 2026'}
          time="1:00 PM - 2:00 PM"
          terms={recurring ? [...terms].sort() : []}
          description="Library, second floor"
        />
        <div class="row">
          <Button compact onclick={() => (terms = ['A', 'B', 'C', 'D'])}
            >Select all</Button
          >
          <Button compact onclick={() => (terms = [])}>None</Button>
        </div>
      </div>
      <h2>Status colors</h2>
      <div class="planner-card">
        <div class="row">
          <span class="section-period-type section-period-type--lab">Lab</span>
          <span class="section-period-type section-period-type--dis">Dis</span>
          <span class="section-period-type section-period-type--sem">Sem</span>
        </div>
      </div>
      <h2>Empty state</h2>
      <div class="planner-card empty-example">
        <EmptyState icon="CALENDAR_PLUS" title="No courses selected yet"
          >Add courses from the catalog, then choose sections to build your
          schedule.</EmptyState
        >
      </div>
    </section>
  </div>
  <h2>Type scale</h2>
  <div class="planner-card">
    {#each ['title', 'section', 'card', 'body', 'detail', 'caption'] as role (role)}
      <div class="sample">
        <span style:font-size={'var(--font-size-' + role + ')'}
          >Elementary Arabic II</span
        ><code>--font-size-{role}</code>
      </div>
    {/each}
  </div>
</main>

<style>
  main {
    width: min(100%, 64rem);
    margin-inline: auto;
    padding: var(--space-6);
    display: grid;
    gap: var(--space-4);
    overflow: auto;
  }
  header,
  .row,
  .sample {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  header,
  .sample {
    justify-content: space-between;
  }
  h1 {
    font-size: var(--font-size-title);
  }
  h2 {
    font-size: var(--font-size-section);
  }
  h3 {
    font-size: var(--font-size-card);
    font-family: var(--font-family-mono);
    margin-right: auto;
  }
  output:empty {
    display: none;
  }
  output {
    overflow-wrap: anywhere;
  }
  output,
  code,
  p {
    font-size: var(--font-size-caption);
    color: var(--color-text-secondary);
  }
  a {
    text-decoration: none;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
    gap: var(--space-6);
  }
  section,
  .planner-card,
  label {
    display: grid;
    gap: var(--space-3);
    align-content: start;
    min-width: 0;
  }
  .empty-example {
    --empty-state-title: var(--font-size-card);
  }
  .planner-card + h2 {
    margin-top: var(--space-2);
  }
  label {
    font-size: var(--font-size-detail);
  }
  @media (max-width: 560px) {
    main {
      padding: var(--space-3);
    }
  }
</style>
